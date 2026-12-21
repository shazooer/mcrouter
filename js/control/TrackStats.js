BR.TrackStats = L.Class.extend({
    update(polyline, segments) {
        if (segments.length == 0) {
            $('#stats-container').hide();
            $('#stats-info').show();
            return;
        }

        $('#stats-container').show();
        $('#stats-info').hide();

        document.getElementById('beeline-warning').hidden = !BR.Routing.hasBeeline(segments);

        var stats = this.calcStats(polyline, segments),
            METERS_PER_MILE = 1609.344,
            FEET_PER_METER = 3.28084,
            length1 = L.Util.formatNum(stats.trackLength / METERS_PER_MILE, 1).toLocaleString(),
            length3 = L.Util.formatNum(stats.trackLength / METERS_PER_MILE, 3).toLocaleString(undefined, {
                minimumFractionDigits: 3,
            }),
            formattedAscend = Math.round(stats.filteredAscend * FEET_PER_METER).toLocaleString(),
            formattedPlainAscend = Math.round(stats.plainAscend * FEET_PER_METER).toLocaleString(),
            curve = this.calcCurvature(polyline),
            formattedTime =
                stats.totalTime >= 3600
                    ? Math.floor(stats.totalTime / 3600) + ' h ' + ('0' + Math.floor((stats.totalTime % 3600) / 60)).slice(-2) + ' min'
                    : stats.totalTime >= 60
                      ? Math.floor(stats.totalTime / 60) + ' min'
                      : Math.round(stats.totalTime) + ' s',
            formattedTimeHMS =
                Math.floor(stats.totalTime / 3600) + ':' +
                ('0' + Math.floor((stats.totalTime % 3600) / 60)).slice(-2) + ':' +
                ('0' + Math.floor(stats.totalTime % 60)).slice(-2) + ' (h:mm:ss)';

        $('#distance').html(length1);
        // alternative 3-digit format down to thousandths of a mile as tooltip
        $('#distance').attr('title', length3 + ' mi');
        $('#ascend').html(formattedAscend);
        $('#plainascend').html(formattedPlainAscend);
        $('#curvature').html(Math.round(curve.degPerMi).toLocaleString() + ' \u00b0/mi');
        $('#curvature').attr('title', Math.round(curve.deg).toLocaleString() + '\u00b0 total \u00b7 ' + curve.bends + ' bends \u2265 20\u00b0');
        $('#totaltime').html(formattedTime);
        $('#totaltime').attr('title', formattedTimeHMS);

        var mobilePill = document.getElementById('mobile-route-summary');
        if (mobilePill) {
            mobilePill.hidden = segments.length === 0;
            if (segments.length > 0) {
                mobilePill.textContent = length1 + ' mi  \u00b7  ' + formattedAscend + ' ft  \u00b7  ' + formattedTime;
            }
        }
    },

    calcStats(polyline, segments) {
        var stats = {
            trackLength: 0,
            filteredAscend: 0,
            plainAscend: 0,
            totalTime: 0,
        };
        var i, props;

        for (i = 0; segments && i < segments.length; i++) {
            props = segments[i].feature.properties;
            stats.trackLength += +props['track-length'];
            stats.filteredAscend += +props['filtered ascend'];
            stats.plainAscend += +props['plain-ascend'];
            stats.totalTime += +props['total-time'];
        }

        return stats;
    },

    // Total heading change along the route (\u00b0) and bends of at least 20\u00b0,
    // normalized per mile: a direct measure of how twisty the route is.
    calcCurvature(polyline) {
        var points = polyline && polyline.getLatLngs ? polyline.getLatLngs() : polyline;
        if (!points || points.length < 3) return { deg: 0, bends: 0, degPerMi: 0 };
        var r = Math.PI / 180,
            deg = 0,
            bends = 0,
            len = 0,
            bearing = function (a, b) {
                var f1 = a.lat * r,
                    f2 = b.lat * r,
                    dl = (b.lng - a.lng) * r,
                    y = Math.sin(dl) * Math.cos(f2),
                    x = Math.cos(f1) * Math.sin(f2) - Math.sin(f1) * Math.cos(f2) * Math.cos(dl);
                return Math.atan2(y, x) / r;
            };
        for (var i = 1; i < points.length; i++) {
            len += points[i - 1].distanceTo(points[i]);
            if (i >= 2) {
                var delta = (bearing(points[i - 1], points[i]) - bearing(points[i - 2], points[i - 1]) + 540) % 360 - 180;
                deg += Math.abs(delta);
                if (Math.abs(delta) >= 20) bends++;
            }
        }
        var mi = len / 1609.344;
        return { deg: deg, bends: bends, degPerMi: mi > 0 ? deg / mi : 0 };
    },
});

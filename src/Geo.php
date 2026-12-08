<?php
declare(strict_types=1);

namespace Wichtelberg;

/**
 * Versandkarte: Postleitzahl -> Koordinate (GeoNames, CC BY 4.0) und Routen Schenkender -> Beschenkter.
 * Enthält bewusst keine Namen; Punkte sind PLZ-Mittelpunkte (gerundet auf ~1 km).
 * Projektion muss zu tools/build-geo.js passen: x = lon * 68.2, y = (60 - lat) * 100.
 */
final class Geo
{
    private const KX = 68.2;
    private const KY = 100;
    private const LAT0 = 60;

    /** @var array<string, array<string, array{0: float, 1: float}>> */
    private static array $postal = [];

    public static function project(float $lat, float $lon): array
    {
        return [round($lon * self::KX, 1), round((self::LAT0 - $lat) * self::KY, 1)];
    }

    /** @return array{0: float, 1: float}|null [lat, lon] */
    public static function locate(string $country, string $postalCode): ?array
    {
        if (!isset(self::$postal[$country])) {
            $file = __DIR__ . "/geo/postal-$country.json";
            self::$postal[$country] = is_file($file) ? (json_decode((string) file_get_contents($file), true) ?: []) : [];
        }
        return self::$postal[$country][$postalCode] ?? null;
    }

    /** Luftlinie in km (Haversine). */
    public static function distanceKm(array $a, array $b): float
    {
        [$lat1, $lon1] = array_map('deg2rad', $a);
        [$lat2, $lon2] = array_map('deg2rad', $b);
        $h = sin(($lat2 - $lat1) / 2) ** 2 + cos($lat1) * cos($lat2) * sin(($lon2 - $lon1) / 2) ** 2;
        return 2 * 6371 * asin(min(1, sqrt($h)));
    }

    /** @return array<int, array{id: ?string, name: string, d: string}> */
    public static function basemap(): array
    {
        static $map = null;
        return $map ??= json_decode((string) file_get_contents(__DIR__ . '/geo/basemap.json'), true) ?: [];
    }

    /**
     * Sammelt Punkte und Routen aller übergebenen Runden.
     * @param Service[] $services
     */
    public static function collect(array $services): array
    {
        $points = [];
        $routes = [];
        $stats = [];
        foreach ($services as $s) {
            $r = $s->round;
            $loc = [];
            $unknown = 0;
            foreach ($s->participants() as $p) {
                if (!$p['email_confirmed_at']) {
                    continue; // nur bestätigte Teilnehmer
                }
                $country = $p['address']['country'] ?? $r->country;
                $ll = self::locate($country, (string) $p['address']['postal_code']);
                if ($ll === null) {
                    $unknown++;
                    continue;
                }
                $loc[$p['id']] = $ll;
                $key = $r->slug . ':' . $country . ':' . $p['address']['postal_code'];
                $points[$key] ??= ['round' => $r->slug, 'xy' => self::project($ll[0], $ll[1]), 'count' => 0];
                $points[$key]['count']++;
            }
            $km = 0.0;
            $longest = 0.0;
            $n = 0;
            $shipped = 0;
            if ($s->status() === 'DRAWN') {
                foreach ($s->participants() as $p) {
                    if (!isset($loc[$p['id']], $loc[$p['giftee_id']])) {
                        continue;
                    }
                    $a = $loc[$p['id']];
                    $b = $loc[$p['giftee_id']];
                    $dist = self::distanceKm($a, $b);
                    $km += $dist;
                    $longest = max($longest, $dist);
                    $n++;
                    $shipped += $p['shipment'] ? 1 : 0;
                    $routes[] = ['round' => $r->slug, 'from' => self::project($a[0], $a[1]), 'to' => self::project($b[0], $b[1]), 'shipped' => (bool) $p['shipment'], 'km' => $dist];
                }
            }
            $stats[$r->slug] = [
                'name' => $r->name,
                'countries' => $r->countryLabel(),
                'status' => $s->status(),
                'participants' => count($loc) + $unknown,
                'unknown' => $unknown,
                'routes' => $n,
                'shipped' => $shipped,
                'km' => $km,
                'longest' => $longest,
            ];
        }
        return ['points' => array_values($points), 'routes' => $routes, 'stats' => $stats];
    }
}

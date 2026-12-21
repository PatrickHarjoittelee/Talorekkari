# Laajasalon Ratsut

Selaimessa pyörivä 3D-ratsastuspeli, joka sijoittuu oikeaan Laajasaloon (Helsinki). Alkuperäinen peli: omat nimet, mallit ja mekaniikat.

## Käynnistys

Ei palvelinpuolta eikä build-vaihetta. Tarvitaan vain staattinen web-palvelin:

```bash
cd laajasalon-ratsut
python3 -m http.server 8000
# avaa http://localhost:8000
```

`?demo=1` osoitteen perässä käyttää keksittyä demoaluetta (ei verkkoyhteyttä tarvita).

## Miten maailma syntyy

- Selain hakee Laajasalon tiet, rakennukset, metsät, vedet, rantaviivan ja kioskit OpenStreetMapista (Overpass API).
- Data jäsennetään ja renderöidään selaimessa Three.js:llä. Haku tehdään kerran, ja tulos välimuistitetaan `localStorage`en 7 päiväksi.
- Pelitila (hevonen, kolikot, koti, ystävät) tallentuu `localStorage`en. Mitään ei lähetetä palvelimelle.
- Valo seuraa Helsingin oikeaa auringon asemaa (`L` = aina päivä).

## Pelaaminen

| Näppäin | Toiminto |
|---|---|
| W A S D / nuolet | ratsasta |
| Shift | laukka |
| E | talli / kioski |
| H | aseta koti ja kotitalli tähän |
| T | valikko (pikamatka, kotiosoite, hevosen nimi/väri) |
| M | minikartan zoom |
| L | päivä/oikea valo |
| hiiri (vedä) / rulla | kamera |

Kosketuslaitteella: ruudun joystick, Laukka-, E- ja valikkopainikkeet.

- **Hoitotallit:** ruoki, juota, harjaa, lepuuta. Kotitalli on ilmainen.
- **Kioskit:** kaverit saapuvat, voit tarjota jäätelöä tai kahvit, jutella ja kutsua heidät mukaan ratsastamaan.
- **Koti:** H-näppäimellä paikan päällä tai osoitehaulla (Nominatim).
- **Kolikot** tulevat ratsastamisesta ja 24 kultaisesta hevosenkengästä.

## Lähteet ja lisenssit

- Karttadata © OpenStreetMapin tekijät (ODbL).
- Three.js (MIT) on kopioitu kansioon `vendor/`.

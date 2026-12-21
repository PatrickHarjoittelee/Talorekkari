# Loop Rituals

Looper, rumpukone ja mikrofonilla nauhoitettavat silmukkaraidat. Sama sivu toimii selaimessa ja
Android-sovelluksena (Capacitor). Mikrofoni toimii vasta sovelluksessa.

- `www/index.html` on koko sovellus yhdessä tiedostossa, fontit ovat `www/fonts/`-kansiossa (toimii ilman verkkoa).
- `capacitor.config.json` määrittää sovelluksen nimen ja tunnuksen.
- `www/lib/lame.min.js` on MP3-kooderi (lamejs 1.2.1, LGPL). Jakaminen käyttää Capacitorin Filesystem- ja Share-liitännäisiä.
- `patch-android.sh` lisää luodun Android-projektin manifestiin mikrofonin luvat sekä kuvakkeen ja käynnistyskuvan.
- `icons/` sisältää sovelluksen kuvakkeen: `icon.svg` on lähdekuva, `icon-512.png` esikatselu ja `res/` valmiiksi renderöidyt Android-kuvakkeet.

## APK:n lataus

1. Avaa GitHubissa **Actions** ja valitse työnkulku **Loop Rituals – Android APK**.
2. Valitse onnistunut ajo ja lataa sivun alaosan **Artifacts**-kohdasta `loop-rituals-debug-apk`.
3. Pura zip ja siirrä `app-debug.apk` puhelimeen. Salli asennus tuntemattomista lähteistä ja asenna.
4. Sovellus pyytää mikrofonin luvan ensimmäisellä nauhoituksella.

Ajo käynnistyy, kun `loopiraturi/`-kansioon pusketaan muutos, tai käsin Actions-sivulta (**Run workflow**).

## Paikallinen rakennus

Vaatii Node 20, JDK 17 ja Android SDK:n.

```
cd loopiraturi
npm ci
npx cap add android
./patch-android.sh
npx cap sync android
cd android && ./gradlew assembleDebug
```

APK löytyy polusta `android/app/build/outputs/apk/debug/app-debug.apk`.

Tämä on debug-APK: sen voi asentaa omaan puhelimeen, mutta Play-kauppaa varten tarvitaan allekirjoitettu release-versio.

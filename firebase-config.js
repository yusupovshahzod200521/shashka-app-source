/*
 * Firebase Realtime Database sozlamalari.
 *
 * Onlayn rejimlarni ("Tasodifiy raqib" va "Nikneym bilan topish") ishga tushirish uchun:
 *   1) https://console.firebase.google.com saytida bepul loyiha yarating.
 *   2) Build -> Realtime Database -> Create Database buyrug'ini bosing.
 *   3) Project settings (⚙) -> Your apps -> Web app (</>) -> config qiymatlarini nusxalang.
 *   4) Quyidagi PLACEHOLDER qiymatlarni o'z configingiz bilan almashtiring.
 *   5) Realtime Database -> Rules bo'limida o'yin uchun vaqtincha ruxsat bering:
 *
 *      {
 *        "rules": {
 *          ".read": true,
 *          ".write": true
 *        }
 *      }
 *
 *   Eslatma: bu ochiq qoidalar faqat sinov/o'yin uchun. Keyinchalik ularni
 *   Firebase Authentication va tegishli xavfsizlik qoidalari bilan yopish tavsiya etiladi.
 *
 * Config to'ldirilmaguncha "Tasodifiy raqib" va "Nikneym bilan topish"
 * "Onlayn rejim hali ulanmagan (firebase-config.js ni to'ldiring)" xabarini ko'rsatadi,
 * "Botga qarshi" esa har doim oflayn ishlayveradi.
 */
window.FIREBASE_CONFIG = {
  apiKey: "PLACEHOLDER_API_KEY",
  authDomain: "PLACEHOLDER.firebaseapp.com",
  databaseURL: "https://PLACEHOLDER-default-rtdb.firebaseio.com",
  projectId: "PLACEHOLDER",
  storageBucket: "PLACEHOLDER.appspot.com",
  messagingSenderId: "000000000000",
  appId: "1:000000000000:web:PLACEHOLDER"
};

# AcreLogic — Project Context
> **Read this before working on any AcreLogic task.**
> Keep `Current Status` and `Active Work` updated when major milestones are hit.

---

## 📋 What This Project Is
A React Native / Expo mobile app for farm planning and crop management. Helps families and small-scale farmers design their garden/farm plots visually (satellite map view), calculate crop yields, manage bed layouts, and plan food production goals.

---

## 📍 Current Status
> **Active — deployed.** Satellite map screen, farm designer, crop planning, and "Feed My Family" food goal system all functional. Recently added: Growing Goal slider (10–100% food self-sufficiency dial).

---

## 🔨 Active Work
> Update this field at the start of any new session.
> [Last known: Growing Goal % slider added. Minimum 10%. Labelled "Growing Goal:". Deployed.]

---

## 🗂️ Folder Structure

```
AcreLogic/
├── src/
│   ├── screens/
│   │   ├── FarmSatelliteScreen.js   ← ⭐ Main map/farm designer (most complex screen)
│   │   ├── FarmDesignerScreen.js    ← Block/bed layout designer
│   │   └── ...
│   └── components/
├── assets/
├── app.json
└── package.json
```

---

## 🛠️ Tech Stack

| Layer | Technology |
|---|---|
| Framework | React Native + Expo (SDK 52+) |
| Navigation | React Navigation (Stack) |
| Map | `@turf/turf` (geospatial calculations) |
| Storage | `expo-sqlite` + `localStorage` (browser), AsyncStorage (device) |
| File I/O | `expo-file-system`, `expo-sharing` |
| Printing | `expo-print` |
| Hosting/Deploy | Expo EAS (mobile) / Firebase (if web) |

---

## ⚠️ Known Pain Points

- **LocalStorage Persistence:** Block state from `FarmSatelliteScreen.js` must explicitly call `saveFarmData()` after every mutation or saves fail silently.
- **parseInt in `.reduce()` sums:** Any `.reduce()` aggregating a numeric field must cast with `parseInt()` or `parseFloat()` — otherwise JS concatenates strings.
- **Expo Metro max-files error (EPERM):** Fix: `npx expo start --clear`. Kill Metro first.
- **Deploy script:** Use `eas build` for mobile. `npm run deploy` script does not exist.

## 🚫 Prohibition Rules (NEVER violate these)

- **NEVER use `.reduce()` on a numeric field without `parseInt()` or `parseFloat()`.** This causes silent string concatenation bugs (e.g., `"1212"` instead of `24`). Every `.reduce()` that sums a stored number must explicitly cast the type.
- **NEVER run `npm run deploy`** — the script doesn’t exist. Use `eas build --platform ios` / `eas build --platform android` for mobile builds.
- **NEVER modify the Undo/Redo system in `FarmSatelliteScreen.js` without first doing a full code trace** through all delete/undo paths. It has known cascade bugs on multi-delete sequences.
- **NEVER skip `--clear` when restarting Expo after a Metro EPERM error.** Plain `npx expo start` will reload the corrupted cache. Always use `npx expo start --clear`.
- **NEVER mutate farm block state without calling `saveFarmData()` immediately after.** The save is not automatic. Silent failure results in data loss on app reload.

---

## 🔌 Key Commands

```bash
# Start dev server
cd /Users/adairclark/Desktop/AntiGravity/AcreLogic
npx expo start --clear

# Build for production (EAS)
eas build --platform ios
eas build --platform android
```

---

## 📝 Notes

- The satellite map screen (`FarmSatelliteScreen.js`) is the most complex file in the project. Use `StartLine/EndLine` targeted reading when editing it — don't load the whole file.
- Undo/Redo system for delete operations exists in `FarmSatelliteScreen.js` — it has known edge-case bugs around multi-delete sequences. Be careful when modifying this system.

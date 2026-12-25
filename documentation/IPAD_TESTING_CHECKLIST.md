# REALSTRIKE — iPad 9th & 10th Generation Testing Checklist

Use this checklist when testing REALSTRIKE on actual iPad hardware in **Safari**.
*(Desktop and simulated tests have been verified in development; real iPad hardware performance must be verified directly on your tablet.)*

## 1. Launching on Your iPad (Same Wi-Fi)
1. On your Windows PC, start the game server and web client:
   - Terminal 1: `node server/dist/index.js`
   - Terminal 2: `node node_modules/vite/bin/vite.js client --host`
2. Find your PC's local IP address (`ipconfig` -> IPv4 Address, e.g. `192.168.1.42`).
3. On your iPad in **Safari**, open `http://<YOUR_PC_IP>:5173`.
4. Rotate your iPad to **Landscape** orientation.

## 2. Graphics & Performance Verification (iPad 9th Gen Minimum Target)
- [ ] Top-left HUD shows `WebGL2: Active` and `Server: Connected`.
- [ ] Auto-detected preset defaults to `LOW` on iPad 9th Gen (or `MEDIUM` on iPad 10th Gen).
- [ ] Load **Monroe: 108 W Elm & St. Mary's Park** in **Bot Skirmish** and **Zombies Survival**.
- [ ] Verify stable **30+ FPS** on iPad 9th Gen (aim for 60 FPS on iPad 10th Gen) in the telemetry readout (`FPS | Preset | Scale % | Calls | Tris`).
- [ ] Confirm Adaptive Dynamic Resolution scales down smoothly if FPS dips, without causing aim stutter.
- [ ] Switch to another Safari tab for 15 seconds, then return — verify controls & rendering resume cleanly without freezing.

## 3. Touchscreen Controls Verification
- [ ] Left thumb virtual joystick moves smoothly and triggers auto-sprint on outer forward rim.
- [ ] Right thumb swipe aims smoothly without accidentally opening menus.
- [ ] Simultaneous movement + aiming + **FIRE** button works with zero touch conflicts.
- [ ] **ADS**, **JUMP**, **SLIDE**, **RLD**, and **SWAP** buttons respond immediately.
- [ ] Open **Controls** -> **Customize Touch Layout** -> drag buttons to preferred positions -> tap Done -> reload page and confirm layout persisted.

## 4. Gameplay & Multiplayer Verification (2–8 Players)
- [ ] Test **Loadout / Gunsmith**: swap weapons (M4A1, MP5, M870, AX-50, M249, P226) and attach optics/suppressor/extended mag; verify stats & recoil change.
- [ ] Test **Private Match** with a friend (or second browser/PC): join via Room Code on **Monroe: 108 W Elm & St. Mary's Park**.
- [ ] Verify **FFA**, **TDM** (team colors & scores), **Domination** (A/B/C capture rings), and **Search & Destroy** (hold **PLANT / DEFUSE** button inside Site A or B).
- [ ] Verify kills, headshots, XP, and Challenges persist in the **PROGRESSION** and **PROFILE** tabs.

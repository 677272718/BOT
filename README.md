# เว็บยืนยันตัวตน Discord + คำสั่งบอท /รับยศ

ไฟล์ที่ต้องใช้ (วางโครงสร้างนี้บน Replit):
```
server.js
bot.js
store.js
package.json
public/index.html
public/bg.mp4
```
`.env.example` และ `README.md` ไว้อ่านเท่านั้น (ค่าใน `.env.example` ให้ใส่ที่ Secrets)

## วิธีใช้คำสั่ง
พิมพ์ `/รับยศ` ในเซิร์ฟเวอร์ แล้วเลือก
- **ยศ** — ยศที่จะมอบเมื่อยืนยันสำเร็จ
- **ห้อง** — ห้องที่จะส่งแผงยืนยัน
- **gif** — อัปโหลดรูป GIF/รูปภาพ (ไม่บังคับ) หรือใช้ **ลิงก์gif** ใส่ลิงก์ https
- **หัวข้อ / ข้อความ** — ไม่บังคับ

บอทจะส่งการ์ดพร้อมปุ่ม "ยืนยันตัวตน" ไปที่ห้องนั้น ผู้ใช้กดแล้วเข้าสู่ระบบด้วย Discord ได้ยศทันที
สั่งหลายครั้งได้ (คนละยศ/คนละห้อง) และใช้ได้หลายเซิร์ฟเวอร์

## ใครใช้คำสั่งได้
- ตั้ง `ADMIN_ROLE_IDS` = ไอดียศดูแล (หลายยศคั่นด้วย `,`) → เฉพาะผู้มียศนั้น
- ไม่ตั้ง → เฉพาะผู้มีสิทธิ์ Administrator
- เจ้าของเซิร์ฟเวอร์ใช้ได้เสมอ
- ไม่อนุญาตให้เลือกยศที่มีสิทธิ์ Administrator เพื่อความปลอดภัย

## ตั้งค่า Discord Developer Portal
1. **OAuth2 → Redirects** เพิ่ม `https://<ลิงก์Replit>/callback`
2. เชิญบอทด้วย scope **bot** + **applications.commands** และสิทธิ์ Manage Roles, Send Messages, Embed Links, Attach Files
3. ลากยศบอทให้อยู่ **สูงกว่า** ยศที่จะมอบ

## Secrets บน Replit
ดู `.env.example`: `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET`, `DISCORD_BOT_TOKEN`, `BASE_URL`, `REDIRECT_URI`, `SESSION_SECRET`, `ADMIN_ROLE_IDS`

Run: `npm install && npm start` (เว็บและบอทรันพร้อมกัน)

## หมายเหตุ
- ผู้ใช้ต้องอยู่ในเซิร์ฟเวอร์ก่อนถึงจะรับยศได้
- เว็บไม่เก็บ OAuth token
- ข้อมูลแผงเก็บใน `data/config.json` ถ้าโฮสต์แบบที่ไฟล์ถูกล้างเมื่อรีสตาร์ท ให้ตั้ง `GUILD_ID` + `ROLE_ID` (หรือ `SERVERS`) สำรองไว้ใน Secrets
- ถ้า Discord ไม่รับชื่อคำสั่งภาษาไทย ตั้ง `COMMAND_NAME=verify` แล้วรันใหม่

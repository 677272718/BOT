// เก็บแผงยืนยันที่แอดมินสั่งผ่านคำสั่งบอท (guild -> ยศ) ลงไฟล์ data/config.json
const fs = require('fs');
const path = require('path');

const FILE = path.join(__dirname, 'data', 'config.json');
let data = { panels: [] };
try {
  data = JSON.parse(fs.readFileSync(FILE, 'utf8'));
  if (!Array.isArray(data.panels)) data.panels = [];
} catch {}

function save() {
  try {
    fs.mkdirSync(path.dirname(FILE), { recursive: true });
    fs.writeFileSync(FILE + '.tmp', JSON.stringify(data, null, 2));
    fs.renameSync(FILE + '.tmp', FILE);
  } catch (e) { console.error('บันทึก config ไม่สำเร็จ:', e.message); }
}

module.exports = {
  addPanel(p) {
    data.panels = data.panels.filter((x) => !(x.guildId === p.guildId && x.roleId === p.roleId && x.channelId === p.channelId));
    data.panels.push({ ...p, t: Date.now() });
    save();
  },
  rolesOf: (guildId) => [...new Set(data.panels.filter((p) => p.guildId === guildId).map((p) => p.roleId))],
  firstGuild: () => (data.panels[0] ? data.panels[0].guildId : null),
};

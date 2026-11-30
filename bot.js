const {
  Client, GatewayIntentBits, Events, SlashCommandBuilder, EmbedBuilder,
  ActionRowBuilder, ButtonBuilder, ButtonStyle, PermissionFlagsBits,
  ChannelType, AttachmentBuilder, MessageFlags,
} = require('discord.js');
const store = require('./store');

const {
  DISCORD_BOT_TOKEN,
  ADMIN_ROLE_IDS = '',          // ไอดียศดูแลที่ใช้คำสั่งได้ (คั่นด้วย ,)
  COMMAND_NAME = 'รับยศ',
  BASE_URL, REDIRECT_URI, REPLIT_DOMAINS,
} = process.env;

const ADMIN_ROLES = ADMIN_ROLE_IDS.split(',').map((s) => s.trim()).filter(Boolean);
const baseUrl = () => (
  BASE_URL ||
  (REDIRECT_URI ? REDIRECT_URI.replace(/\/callback\/?$/, '') : '') ||
  (REPLIT_DOMAINS ? 'https://' + REPLIT_DOMAINS.split(',')[0] : '')
).replace(/\/+$/, '');

const EPH = MessageFlags.Ephemeral;
const client = new Client({ intents: [GatewayIntentBits.Guilds] });

const command = new SlashCommandBuilder()
  .setName(COMMAND_NAME)
  .setDescription('ส่งแผงยืนยันตัวตนรับยศ (เฉพาะยศดูแล)')
  .addRoleOption((o) => o.setName('ยศ').setDescription('ยศที่จะมอบเมื่อยืนยันสำเร็จ').setRequired(true))
  .addChannelOption((o) => o.setName('ห้อง').setDescription('ห้องที่จะส่งแผงยืนยัน')
    .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement).setRequired(true))
  .addAttachmentOption((o) => o.setName('gif').setDescription('อัปโหลดรูป GIF/รูปภาพที่จะแสดงในแผง'))
  .addStringOption((o) => o.setName('ลิงก์gif').setDescription('หรือใส่ลิงก์รูป GIF แทนการอัปโหลด'))
  .addStringOption((o) => o.setName('หัวข้อ').setDescription('หัวข้อของแผง').setMaxLength(100))
  .addStringOption((o) => o.setName('ข้อความ').setDescription('ข้อความอธิบายในแผง').setMaxLength(1000));

// ---------- สิทธิ์: เจ้าของเซิร์ฟเวอร์ หรือผู้มียศดูแล ----------
function hasRole(i, id) {
  const r = i.member && i.member.roles;
  if (!r) return false;
  return r.cache ? r.cache.has(id) : Array.isArray(r) && r.includes(id);
}
function canUse(i) {
  if (i.guild && i.guild.ownerId === i.user.id) return true;
  if (ADMIN_ROLES.length) return ADMIN_ROLES.some((id) => hasRole(i, id));
  return i.memberPermissions ? i.memberPermissions.has(PermissionFlagsBits.Administrator) : false;   // ยังไม่ตั้ง ADMIN_ROLE_IDS = ต้องเป็นแอดมิน
}

async function register(guild) {
  try { await guild.commands.set([command.toJSON()]); console.log(`ลงทะเบียนคำสั่ง /${COMMAND_NAME} ที่ ${guild.name}`); }
  catch (e) { console.error(`ลงทะเบียนคำสั่งที่ ${guild.name} ไม่สำเร็จ:`, e.message); }
}

client.once(Events.ClientReady, async (c) => {
  console.log(`บอทออนไลน์: ${c.user.tag}`);
  for (const g of c.guilds.cache.values()) await register(g);
});
client.on(Events.GuildCreate, register);

client.on(Events.InteractionCreate, async (i) => {
  if (!i.isChatInputCommand() || i.commandName !== COMMAND_NAME) return;
  if (!i.inGuild()) return i.reply({ content: 'ใช้คำสั่งนี้ได้เฉพาะในเซิร์ฟเวอร์', flags: EPH });
  if (!canUse(i)) return i.reply({ content: '⛔ คำสั่งนี้ใช้ได้เฉพาะผู้ที่มียศดูแลเท่านั้น', flags: EPH });

  await i.deferReply({ flags: EPH });
  const say = (content) => i.editReply({ content });

  try {
    const role = i.options.getRole('ยศ', true);
    const channel = i.options.getChannel('ห้อง', true);
    const att = i.options.getAttachment('gif');
    const gifUrl = i.options.getString('ลิงก์gif');
    const title = i.options.getString('หัวข้อ') || 'ยืนยันตัวตนเพื่อรับยศ';
    const text = i.options.getString('ข้อความ') ||
      `กดปุ่มด้านล่างเพื่อเข้าสู่ระบบด้วย Discord แล้วระบบจะมอบยศ <@&${role.id}> ให้คุณอัตโนมัติ`;

    const site = baseUrl();
    if (!site) return say('❌ ยังไม่ได้ตั้ง `BASE_URL` (ลิงก์เว็บของคุณ) ใน Secrets');

    // ตรวจยศ
    const me = i.guild.members.me || await i.guild.members.fetchMe();
    if (role.id === i.guild.id || role.managed) return say('❌ เลือกยศนี้ไม่ได้ (เป็น @everyone หรือยศของบอท/ระบบ)');
    if (role.permissions.has(PermissionFlagsBits.Administrator)) return say('❌ ไม่อนุญาตให้ใช้ยศที่มีสิทธิ์ผู้ดูแลระบบ (Administrator) เพื่อความปลอดภัย');
    if (!me.permissions.has(PermissionFlagsBits.ManageRoles)) return say('❌ บอทไม่มีสิทธิ์ Manage Roles');
    if (me.roles.highest.comparePositionTo(role) <= 0) return say('❌ ยศของบอทต้องอยู่ **สูงกว่า** ยศที่จะมอบ (ลากยศบอทขึ้นในตั้งค่าเซิร์ฟเวอร์)');

    // ตรวจสิทธิ์ในห้อง
    const perms = channel.permissionsFor(me);
    const need = [
      [PermissionFlagsBits.ViewChannel, 'ดูห้อง'], [PermissionFlagsBits.SendMessages, 'ส่งข้อความ'],
      [PermissionFlagsBits.EmbedLinks, 'ฝังลิงก์'], [PermissionFlagsBits.AttachFiles, 'แนบไฟล์'],
    ].filter(([f]) => !perms || !perms.has(f)).map(([, n]) => n);
    if (need.length) return say(`❌ บอทไม่มีสิทธิ์ในห้อง <#${channel.id}>: ${need.join(', ')}`);

    // รูป GIF (อัปโหลดซ้ำเป็นไฟล์ของบอท ลิงก์จะไม่หมดอายุ)
    const files = [];
    let image = null;
    if (att) {
      if (!(att.contentType || '').startsWith('image/')) return say('❌ ไฟล์ที่แนบต้องเป็นรูปภาพ/GIF');
      if (att.size > 10 * 1024 * 1024) return say('❌ ไฟล์ใหญ่เกิน 10MB');
      let name = (att.name || 'image.gif').replace(/[^\w.\-]/g, '_');
      if (!/\.\w+$/.test(name)) name += '.gif';
      files.push(new AttachmentBuilder(att.url, { name }));
      image = `attachment://${name}`;
    } else if (gifUrl) {
      if (!/^https:\/\//i.test(gifUrl)) return say('❌ ลิงก์รูปต้องขึ้นต้นด้วย https://');
      image = gifUrl;
    }

    const embed = new EmbedBuilder()
      .setColor(0x9b5cff).setTitle(title).setDescription(text).setFooter({ text: 'SERVER VERIFY' });
    if (image) embed.setImage(image);

    const url = `${site}/?guild=${i.guildId}&r=${role.id}`;
    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel('ยืนยันตัวตน').setURL(url)
    );

    const msg = await channel.send({ embeds: [embed], components: [row], files });
    store.addPanel({ guildId: i.guildId, roleId: role.id, channelId: channel.id, messageId: msg.id });
    await say(`✅ ส่งแผงยืนยันไปที่ <#${channel.id}> แล้ว — ผู้ที่ยืนยันจะได้ยศ <@&${role.id}>`);
  } catch (e) {
    console.error(e);
    await say('❌ เกิดข้อผิดพลาด ลองใหม่อีกครั้ง หรือเช็ก Console ของ Replit');
  }
});

module.exports = { start: () => client.login(DISCORD_BOT_TOKEN) };

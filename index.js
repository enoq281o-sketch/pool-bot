require('dotenv').config();

const {
  Client,
  GatewayIntentBits,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  StringSelectMenuBuilder,
  REST,
  Routes,
  SlashCommandBuilder
} = require('discord.js');

const fs = require('fs');
const fetch = global.fetch;

const client = new Client({
  intents: [GatewayIntentBits.Guilds]
});

// ===== データ =====
let data = {};
if (fs.existsSync('./data.json')) {
  data = JSON.parse(fs.readFileSync('./data.json'));
}

function saveData() {
  fs.writeFileSync('./data.json', JSON.stringify(data, null, 2));
}

function getGuildData(guildId) {
  if (!data[guildId]) {
    data[guildId] = { balance: 0, history: [], stats: {} };
  }
  return data[guildId];
}

function getTime() {
  return new Date().toLocaleString("ja-JP");
}

let temp = {};

function addStat(g, type, cat, amt) {
  if (!g.stats[type]) g.stats[type] = {};
  if (!g.stats[type][cat]) g.stats[type][cat] = 0;
  g.stats[type][cat] += amt;
}

async function sendEmbed(title, color, user, amount, note, balance) {
  await fetch(process.env.WEBHOOK_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      embeds: [{
        title,
        color,
        description:
          `👤 ${user}\n💵 ${amount}\n📝 ${note}\n🏦 ${balance}円`,
        footer: { text: getTime() }
      }]
    })
  });
}

function addHistory(g, text) {
  g.history.unshift(text);
  if (g.history.length > 20) g.history.pop();
}

// ===== 起動 =====
client.once('ready', async () => {
  console.log(`ログイン: ${client.user.tag}`);

  const rest = new REST({ version: '10' }).setToken(process.env.TOKEN);

  await rest.put(
    Routes.applicationCommands(client.user.id),
    {
      body: [
        new SlashCommandBuilder()
          .setName('pool')
          .setDescription('プール金')
      ]
    }
  );
});

// ===== 操作 =====
client.on('interactionCreate', async interaction => {

  if (!interaction.guildId) return;
  const g = getGuildData(interaction.guildId);

  // コマンド
  if (interaction.isChatInputCommand()) {
    if (interaction.commandName === 'pool') {

      return interaction.reply({
        content: "💎 プール金",
        components: [
          new ActionRowBuilder().addComponents(
            new ButtonBuilder().setCustomId('deposit').setLabel('入金').setStyle(ButtonStyle.Success),
            new ButtonBuilder().setCustomId('withdraw').setLabel('出金').setStyle(ButtonStyle.Danger)
          ),
          new ActionRowBuilder().addComponents(
            new ButtonBuilder().setCustomId('balance').setLabel('残高').setStyle(ButtonStyle.Primary),
            new ButtonBuilder().setCustomId('history').setLabel('履歴').setStyle(ButtonStyle.Secondary)
          )
        ]
      });
    }
  }

  // ボタン
  if (interaction.isButton()) {

    if (interaction.customId === 'deposit' || interaction.customId === 'withdraw') {

      temp[interaction.user.id] = { type: interaction.customId };

      const options = interaction.customId === 'deposit'
        ? ['大型プール', 'みかじめプール', 'その他']
        : ['罰金補填', '物資購入', 'その他'];

      const select = new StringSelectMenuBuilder()
        .setCustomId('note')
        .addOptions(options.map(o => ({ label: o, value: o })));

      return interaction.reply({
        content: "用途選択",
        components: [new ActionRowBuilder().addComponents(select)],
        ephemeral: true
      });
    }

    if (interaction.customId === 'balance') {
      return interaction.reply({ content: `残高: ${g.balance}`, ephemeral: true });
    }

    if (interaction.customId === 'history') {
      return interaction.reply({
        content: g.history.join("\n") || "なし",
        ephemeral: true
      });
    }
  }

  // セレクト
  if (interaction.isStringSelectMenu()) {

    const note = interaction.values[0];

    const modal = new ModalBuilder()
      .setCustomId('form')
      .setTitle('入力');

    const amount = new TextInputBuilder()
      .setCustomId('amount')
      .setLabel('金額')
      .setStyle(TextInputStyle.Short);

    const noteInput = new TextInputBuilder()
      .setCustomId('note')
      .setLabel('備考（その他なら入力）')
      .setStyle(TextInputStyle.Short);

    modal.addComponents(
      new ActionRowBuilder().addComponents(amount),
      new ActionRowBuilder().addComponents(noteInput)
    );

    temp[interaction.user.id].note = note;

    return interaction.showModal(modal);
  }

  // モーダル
  if (interaction.isModalSubmit()) {

    await interaction.deferReply({ ephemeral: true });

    const amount = parseInt(interaction.fields.getTextInputValue('amount'));
    let note = interaction.fields.getTextInputValue('note');

    const info = temp[interaction.user.id];

    if (!info) return interaction.editReply("やり直して");

    if (!note) note = info.note;

    if (isNaN(amount)) return interaction.editReply("数字入れて");

    const user = interaction.user.username;

    if (info.type === 'deposit') {
      g.balance += amount;
      addStat(g, 'deposit', note, amount);
      addHistory(g, `+${amount} (${note})`);
      await sendEmbed("入金", 0x00ff00, user, amount, note, g.balance);
    }

    if (info.type === 'withdraw') {
      if (g.balance < amount) return interaction.editReply("残高不足");

      g.balance -= amount;
      addStat(g, 'withdraw', note, amount);
      addHistory(g, `-${amount} (${note})`);
      await sendEmbed("出金", 0xff0000, user, amount, note, g.balance);
    }

    saveData();
    delete temp[interaction.user.id];

    return interaction.editReply("完了");
  }
});

client.login(process.env.TOKEN);
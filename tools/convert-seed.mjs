// Writes seed/*.json from the MySQL dump of the Java server:
//   node tools/convert-seed.mjs "<...>/3. Data.sql" "<...>/2. Schema.sql"
// The INSERTs carry no column names, so those come from the schema.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { changeParameters, changeRewards, changeShop } from './seed-changes.mjs';

/** Columns that keep their name. */
const same = (names) => Object.fromEntries(names.split(' ').map((name) => [name, name]));
const RANKS = [1, 2, 3, 4, 5, 6, 7, 8];

/** Seed file -> its table, and per column the field it becomes (null = dropped). */
const TABLES = {
  achievements: {
    table: 'achievement',
    columns: {
      ID: '_id',
      auto_update: 'autoUpdate',
      progress_text: 'progressText',
      should_overwrite_progress: 'shouldOverwriteProgress',
      stat_conversion: 'statConversion',
      update_trigger: 'updateTrigger',
      update_value: 'updateValue',
      badge_definition_id: 'badgeDefinitionId',
      ...same('category name visible'),
    },
  },
  achievementRanks: {
    table: 'achievement_rank',
    columns: {
      ID: '_id',
      reward_description: 'rewardDescription',
      reward_type: 'rewardType',
      reward_visual_style: 'rewardVisualStyle',
      threshold_value: 'thresholdValue',
      achievement_id: 'achievementId',
      ...same('points rank rarity'),
    },
  },
  achievementRewards: {
    table: 'achievement_reward',
    columns: {
      ID: '_id',
      internal_reward_description: 'internalRewardDescription',
      reward_description: 'rewardDescription',
      rewardScript: 'rewardScript',
    },
  },
  amplifiers: {
    table: 'amplifiers',
    columns: { id: '_id', product_id: 'productId', ...same('ampType cashMultiplier repMultiplier') },
  },
  badgeDefinitions: {
    table: 'badge_definition',
    columns: { ID: '_id', ...same('background border description icon name') },
  },
  basketDefinitions: { table: 'basketdefinition', columns: { productId: '_id', ownedCarTrans: 'ownedCarTrans' } },
  carClasses: {
    table: 'car_classes',
    columns: {
      store_name: '_id',
      full_name: 'fullName',
      ts_stock: 'tsStock',
      ts_var1: 'tsVar1',
      ts_var2: 'tsVar2',
      ts_var3: 'tsVar3',
      ac_stock: 'acStock',
      ac_var1: 'acVar1',
      ac_var2: 'acVar2',
      ac_var3: 'acVar3',
      ha_stock: 'haStock',
      ha_var1: 'haVar1',
      ha_var2: 'haVar2',
      ha_var3: 'haVar3',
      product_id: 'productId',
      ...same('manufactor model hash'),
    },
  },
  cardPacks: {
    table: 'card_pack',
    columns: { ID: '_id', entitlementTag: 'entitlementTag' },
    items: { table: 'card_pack_item', parent: 'cardPackEntity_ID', columns: { ID: 'id', script: 'script' } },
  },
  categories: {
    table: 'category',
    columns: {
      idcategory: '_id',
      ...same('catalogVersion categories displayName filterType icon id longDescription name priority'),
      ...same('shortDescription showInNavigationPane showPromoPage webIcon'),
    },
  },
  chatRooms: { table: 'chat_room', columns: { ID: '_id', ...same('amount longName shortName') } },
  events: {
    table: 'event',
    columns: {
      ID: '_id',
      singleplayer_reward_config_id: 'singleplayerRewardConfigId',
      multiplayer_reward_config_id: 'multiplayerRewardConfigId',
      private_reward_config_id: 'privateRewardConfigId',
      ...same('eventModeId isEnabled isLocked rewardsTimeLimit maxCarClassRating maxLevel maxPlayers'),
      ...same('minCarClassRating minLevel name carClassHash trackLength isRotationEnabled dnfTimerTime'),
      ...same('lobbyCountdownTime legitTime isDnfEnabled isRaceAgainEnabled'),
    },
  },
  eventRewards: {
    table: 'event_reward',
    columns: {
      ID: '_id',
      ...same('baseRepReward levelRepRewardMultiplier finalRepRewardMultiplier perfectStartRepMultiplier'),
      ...same('topSpeedRepMultiplier baseCashReward levelCashRewardMultiplier finalCashRewardMultiplier'),
      ...same('perfectStartCashMultiplier topSpeedCashMultiplier minTopSpeedTrigger'),
      ...same(RANKS.map((rank) => `rank${rank}RepMultiplier rank${rank}CashMultiplier`).join(' ')),
      ...Object.fromEntries(RANKS.map((rank) => [`rewardTable_rank${rank}_id`, `rewardTableRank${rank}Id`])),
    },
  },
  levelReps: { table: 'level_rep', columns: { level: '_id', expPoint: 'expPoint' } },
  parameters: {
    table: 'parameter',
    columns: { name: '_id', value: 'value' },
    // Rows the Java server does not have.
    extra: [
      { _id: 'PURSUIT_MAX_REWARD_PER_MINUTE', value: '50000' },
      { _id: 'PURSUIT_MAX_REWARD', value: '500000' },
    ],
    // These come from .env, or have no meaning without Redis and Openfire.
    skip: new Set([
      'ADMIN_AUTH',
      'ANNOUNCEMENT_AUTH',
      'ENABLE_REDIS',
      'OPENFIRE_ADDRESS',
      'OPENFIRE_TOKEN',
      'SERVER_ADDRESS',
      'UDP_FREEROAM_IP',
      'UDP_FREEROAM_PORT',
      'UDP_RACE_IP',
      'UDP_RACE_PORT',
      'XMPP_IP',
      'XMPP_PORT',
    ]),
  },
  products: {
    table: 'product',
    columns: {
      id: '_id',
      ...same('accel brand categoryId categoryName currency description dropWeight durationMinute enabled'),
      ...same('entitlementTag handling hash icon isDropable level longDescription minLevel premium price'),
      ...same('priority productId productTitle productType rarity resalePrice secondaryIcon skillValue subType'),
      ...same('topSpeed useCount visualStyle webIcon webLocation parentProductId'),
      bundleItems: null,
      rewardTitle: null,
      isGift: null,
    },
  },
  rewardTables: {
    table: 'reward_table',
    columns: { ID: '_id', name: 'name' },
    items: {
      table: 'reward_table_item',
      parent: 'rewardTableEntity_ID',
      columns: { ID: 'id', script: 'script', dropWeight: 'dropWeight' },
    },
  },
  treasureHuntConfigs: {
    table: 'treasure_hunt_config',
    columns: {
      ID: '_id',
      base_cash: 'baseCash',
      base_rep: 'baseRep',
      cash_multiplier: 'cashMultiplier',
      rep_multiplier: 'repMultiplier',
      streak: 'streak',
      reward_table_id: 'rewardTableId',
    },
  },
  vinylProducts: {
    table: 'vinylproduct',
    columns: {
      id: '_id',
      ...same('bundleItems categoryId categoryName currency description durationMinute enabled entitlementTag'),
      ...same('hash icon level longDescription minLevel premium price priority productId productTitle'),
      ...same('productType secondaryIcon useCount visualStyle webIcon webLocation parentCategoryId'),
    },
  },
};

const ESCAPES = { n: '\n', r: '\r', t: '\t', 0: '\0', b: '\b', Z: '\x1a' };

/** Tokens of a mysqldump: words, `names`, 'strings', numbers and punctuation; comments are dropped. */
function tokenize(sql) {
  const tokens = [];
  const isDigit = (c) => c >= '0' && c <= '9';
  const isWord = (c) => /[A-Za-z0-9_]/.test(c);
  let at = 0;
  while (at < sql.length) {
    const c = sql[at];
    if (c === '-' && sql[at + 1] === '-') {
      const end = sql.indexOf('\n', at);
      at = end < 0 ? sql.length : end;
    } else if (c === '/' && sql[at + 1] === '*') {
      at = sql.indexOf('*/', at + 2) + 2;
      if (at < 2) throw new Error('unterminated comment');
    } else if (c === "'" || c === '`') {
      let value = '';
      for (at += 1; sql[at] !== c || sql[at + 1] === c; at += 1) {
        if (at >= sql.length) throw new Error('unterminated string');
        if (sql[at] === '\\') {
          at += 1;
          value += ESCAPES[sql[at]] ?? sql[at];
        } else {
          if (sql[at] === c) at += 1;
          value += sql[at];
        }
      }
      at += 1;
      tokens.push({ kind: c === '`' ? 'name' : 'string', value });
    } else if (isDigit(c) || (c === '-' && isDigit(sql[at + 1]))) {
      let end = at + 1;
      while (isDigit(sql[end]) || sql[end] === '.' || sql[end] === 'e' || (sql[end - 1] === 'e' && '+-'.includes(sql[end]))) {
        end += 1;
      }
      tokens.push({ kind: 'number', value: Number(sql.slice(at, end)) });
      at = end;
    } else if (isWord(c)) {
      let end = at + 1;
      while (end < sql.length && isWord(sql[end])) end += 1;
      tokens.push({ kind: 'word', value: sql.slice(at, end) });
      at = end;
    } else {
      if (c.trim() !== '') tokens.push({ kind: 'punct', value: c });
      at += 1;
    }
  }
  return tokens;
}

const is = (token, value) => token !== undefined && token.kind !== 'string' && token.value === value;

/** Table -> column names, in order. */
function readColumns(tokens) {
  const tables = new Map();
  for (let at = 0; at < tokens.length; at += 1) {
    if (!is(tokens[at], 'CREATE') || !is(tokens[at + 1], 'TABLE')) continue;
    const columns = [];
    tables.set(tokens[at + 2].value, columns);
    at += 3;
    let depth = 0;
    let startOfEntry = false;
    do {
      const token = tokens[at];
      if (startOfEntry && token.kind === 'name') columns.push(token.value);
      startOfEntry = depth === 1 && is(token, ',');
      if (is(token, '(')) {
        depth += 1;
        startOfEntry = depth === 1;
      }
      if (is(token, ')')) depth -= 1;
      at += 1;
    } while (depth > 0);
  }
  return tables;
}

/** Table -> rows of values, in the order of the dump. */
function readRows(tokens) {
  const tables = new Map();
  for (let at = 0; at < tokens.length; at += 1) {
    if (!is(tokens[at], 'INSERT') || !is(tokens[at + 1], 'INTO')) continue;
    const table = tokens[at + 2].value;
    if (!is(tokens[at + 3], 'VALUES')) throw new Error(`${table}: INSERT without VALUES`);
    const rows = tables.get(table) ?? [];
    tables.set(table, rows);
    at += 4;
    while (is(tokens[at], '(')) {
      const row = [];
      do {
        at += 1;
        const token = tokens[at];
        if (token.kind === 'string' || token.kind === 'number') {
          row.push(token.value);
        } else if (is(token, 'NULL')) {
          row.push(null);
        } else if (is(token, '_binary')) {
          at += 1;
          const byte = tokens[at].value;
          if (byte !== '\0' && byte !== '\x01') throw new Error(`${table}: unknown bit value`);
          row.push(byte === '\x01');
        } else {
          throw new Error(`${table}: unknown value ${token.value}`);
        }
        at += 1;
      } while (is(tokens[at], ','));
      if (!is(tokens[at], ')')) throw new Error(`${table}: expected the end of a row`);
      rows.push(row);
      at += 1;
      if (is(tokens[at], ',')) at += 1;
    }
  }
  return tables;
}

/** The rows of a table as objects with the fields of the contract; `_id` or `id` first. */
function mapRows(table, mapping, columnsOf, rowsOf) {
  const columns = columnsOf.get(table);
  if (!columns) throw new Error(`${table}: not in the schema`);
  const unknown = columns.filter((column) => !(column in mapping));
  const missing = Object.keys(mapping).filter((column) => !columns.includes(column));
  if (unknown.length || missing.length) {
    throw new Error(`${table}: unmapped columns [${unknown.join(' ')}], unknown mappings [${missing.join(' ')}]`);
  }
  return (rowsOf.get(table) ?? []).map((values) => {
    if (values.length !== columns.length) throw new Error(`${table}: a row of ${values.length} values`);
    const entries = columns.flatMap((column, index) => (mapping[column] ? [[mapping[column], values[index]]] : []));
    entries.sort(([a], [b]) => Number(b === '_id' || b === 'id') - Number(a === '_id' || a === 'id'));
    return Object.fromEntries(entries);
  });
}

function convert(dataFile, schemaFile) {
  const columnsOf = readColumns(tokenize(readFileSync(schemaFile, 'utf8')));
  const rowsOf = readRows(tokenize(readFileSync(dataFile, 'utf8')));
  const folder = new URL('../seed/', import.meta.url);
  mkdirSync(folder, { recursive: true });
  const seed = new Map();

  for (const [name, { table, columns, items, skip, extra = [] }] of Object.entries(TABLES)) {
    let rows = mapRows(table, columns, columnsOf, rowsOf).filter((row) => !skip?.has(row._id));
    if (items) {
      const children = mapRows(items.table, { ...items.columns, [items.parent]: 'parent' }, columnsOf, rowsOf);
      children.sort((a, b) => a.id - b.id);
      rows = rows.map((row) => ({
        ...row,
        items: children.filter((child) => child.parent === row._id).map(({ parent, ...child }) => child),
      }));
    }
    seed.set(name, [...rows, ...extra]);
  }
  changeShop(seed.get('products'), seed.get('basketDefinitions'));
  changeRewards(seed.get('rewardTables'));
  changeParameters(seed.get('parameters'));
  for (const [name, rows] of seed) {
    const lines = rows.map((row) => JSON.stringify(row)).join(',\n');
    writeFileSync(fileURLToPath(new URL(`${name}.json`, folder)), `[\n${lines}\n]\n`);
    console.log(`${name}: ${rows.length}`);
  }
}

const [dataFile, schemaFile] = process.argv.slice(2);
if (!dataFile || !schemaFile) {
  console.error('usage: node tools/convert-seed.mjs <3. Data.sql> <2. Schema.sql>');
  process.exit(1);
}
convert(dataFile, schemaFile);

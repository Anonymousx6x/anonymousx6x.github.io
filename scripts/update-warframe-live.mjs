#!/usr/bin/env node
/* Fetch the Warframe world state and write a static live.json for the
   GitHub Pages app. Primary source is the official world-state feed; if
   that host cannot be reached (it has refused hosted runner IPs while
   answering elsewhere), fall back to the community world-state API,
   which serves the same state in a parsed form. The app itself fetches
   live in the browser, so this file is the offline fallback snapshot.
   Node built-ins only. No API key. */

import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = join(ROOT, "warframe-loadouts/data/live.json");
const MAPS = join(ROOT, "warframe-loadouts/data/world-maps.json");
const SOURCE = "https://api.warframe.com/cdn/worldState.php";
const ALT_SOURCE = "https://api.warframestat.us/pc/";

const MISSIONS = {
  MT_ASSASSINATION: "Assassination",
  MT_EXTERMINATION: "Exterminate",
  MT_SURVIVAL: "Survival",
  MT_RESCUE: "Rescue",
  MT_SABOTAGE: "Sabotage",
  MT_CAPTURE: "Capture",
  MT_INTEL: "Spy",
  MT_DEFENSE: "Defense",
  MT_MOBILE_DEFENSE: "Mobile Defense",
  MT_TERRITORY: "Interception",
  MT_RETRIEVAL: "Hijack",
  MT_EXCAVATE: "Excavation",
  MT_PURIFY: "Infested Salvage",
  MT_ARTIFACT: "Disruption",
  MT_CORRUPTION: "Void Flood",
  MT_VOID_CASCADE: "Void Cascade",
  MT_ARMAGEDDON: "Void Armageddon",
  MT_ALCHEMY: "Alchemy",
  MT_ASCENSION: "Ascension",
  MT_ENDLESS_CAPTURE: "Legacyte Harvest",
  MT_CONVOY_DEFENSE: "Convoy",
  MT_RAILJACK: "Railjack",
  MT_LANDSCAPE: "Free Roam",
  MT_DESCENT: "The Descendia"
};

const TIERS = {
  VoidT1: "Lith",
  VoidT2: "Meso",
  VoidT3: "Neo",
  VoidT4: "Axi",
  VoidT5: "Requiem",
  VoidT6: "Omnia"
};

const BOSSES = {
  SORTIE_BOSS_ALAD: "Alad V",
  SORTIE_BOSS_AMAR: "Archon Amar",
  SORTIE_BOSS_AMBULAS: "Ambulas",
  SORTIE_BOSS_BOREAL: "Archon Boreal",
  SORTIE_BOSS_CORRUPTED_VOR: "Corrupted Vor",
  SORTIE_BOSS_NEF: "Nef Anyo",
  SORTIE_BOSS_HEK: "Councilor Vay Hek",
  SORTIE_BOSS_HYENA: "Hyena Pack",
  SORTIE_BOSS_INFALAD: "Mutalist Alad V",
  SORTIE_BOSS_JACKAL: "Jackal",
  SORTIE_BOSS_KELA: "Kela De Thaym",
  SORTIE_BOSS_KRIL: "Lieutenant Lech Kril",
  SORTIE_BOSS_LEPHANTIS: "Lephantis",
  SORTIE_BOSS_NIRA: "Archon Nira",
  SORTIE_BOSS_PHORID: "Phorid",
  SORTIE_BOSS_RAPTOR: "Raptors",
  SORTIE_BOSS_RUK: "General Sargas Ruk",
  SORTIE_BOSS_TYL: "Tyl Regor",
  SORTIE_BOSS_VOR: "Captain Vor"
};

const SORTIE_MODS = {
  SORTIE_MODIFIER_LOW_ENERGY: "Energy Reduction",
  SORTIE_MODIFIER_IMPACT: "Enemy Physical Enhancement: Impact",
  SORTIE_MODIFIER_SLASH: "Enemy Physical Enhancement: Slash",
  SORTIE_MODIFIER_PUNCTURE: "Enemy Physical Enhancement: Puncture",
  SORTIE_MODIFIER_EXIMUS: "Eximus Stronghold",
  SORTIE_MODIFIER_MAGNETIC: "Enemy Elemental Enhancement: Magnetic",
  SORTIE_MODIFIER_CORROSIVE: "Enemy Elemental Enhancement: Corrosive",
  SORTIE_MODIFIER_VIRAL: "Enemy Elemental Enhancement: Viral",
  SORTIE_MODIFIER_ELECTRICITY: "Enemy Elemental Enhancement: Electricity",
  SORTIE_MODIFIER_RADIATION: "Enemy Elemental Enhancement: Radiation",
  SORTIE_MODIFIER_FIRE: "Enemy Elemental Enhancement: Heat",
  SORTIE_MODIFIER_EXPLOSION: "Enemy Elemental Enhancement: Blast",
  SORTIE_MODIFIER_FREEZE: "Enemy Elemental Enhancement: Cold",
  SORTIE_MODIFIER_POISON: "Enemy Elemental Enhancement: Toxin",
  SORTIE_MODIFIER_HAZARD_RADIATION: "Environmental Hazard: Radiation Pockets",
  SORTIE_MODIFIER_HAZARD_MAGNETIC: "Environmental Hazard: Electromagnetic Anomalies",
  SORTIE_MODIFIER_HAZARD_FOG: "Environmental Hazard: Dense Fog",
  SORTIE_MODIFIER_HAZARD_FIRE: "Environmental Hazard: Fire",
  SORTIE_MODIFIER_HAZARD_ICE: "Environmental Effect: Cryogenic Leakage",
  SORTIE_MODIFIER_HAZARD_COLD: "Environmental Effect: Extreme Cold",
  SORTIE_MODIFIER_ARMOR: "Augmented Enemy Armor",
  SORTIE_MODIFIER_SHIELDS: "Enhanced Enemy Shields",
  SORTIE_MODIFIER_SECONDARY_ONLY: "Weapon Restriction: Pistol Only",
  SORTIE_MODIFIER_SHOTGUN_ONLY: "Weapon Restriction: Shotgun Only",
  SORTIE_MODIFIER_SNIPER_ONLY: "Weapon Restriction: Sniper Only",
  SORTIE_MODIFIER_RIFLE_ONLY: "Weapon Restriction: Assault Rifle Only",
  SORTIE_MODIFIER_MELEE_ONLY: "Weapon Restriction: Melee Only",
  SORTIE_MODIFIER_BOW_ONLY: "Weapon Restriction: Bow Only"
};

const RELAYS = {
  MercuryHUB: "Larunda Relay (Mercury)",
  VenusHUB: "Vesper Relay (Venus)",
  EarthHUB: "Strata Relay (Earth)",
  SaturnHUB: "Kronia Relay (Saturn)",
  PlutoHUB: "Orcus Relay (Pluto)",
  ErisHUB: "Kuiper Relay (Eris)",
  EuropaHUB: "Leonov Relay (Europa)",
  TradeHUB1: "Maroo's Bazaar (Mars)"
};

const FACTIONS = {
  FC_MITW: "The Murmur",
  FC_TECHROT: "Techrot",
  FC_GRINEER: "Grineer",
  FC_CORPUS: "Corpus",
  FC_INFESTATION: "Infested",
  FC_OROKIN: "Orokin",
  FC_SENTIENT: "Sentient",
  FC_CORRUPTED: "Corrupted",
  FC_TAU_SENTIENT: "Fornax Drowners",
  FC_DAZANNAH: "Sump Dazannah"
};

const ARCHIMEDEA = {
  ChemicalNoise: "Noise Suppression",
  ContaminationZone: "Hold Your Breath",
  DisruptiveSounds: "Vamp Rock",
  DoubleTroubleLegacyte: "Mitosis",
  EscalateImmediately: "Cache Crash",
  ExplosiveEnergy: "Miasmite Mash",
  FortifiedFoes: "Sealed Armor",
  GestatingTumors: "Sporogenesis",
  HighScalingLegacyte: "Growth Hormones",
  HostileSecurity: "Disruptive Sounds",
  MutatedEnemies: "Parallel Evolution",
  TankReinforcements: "Reinforcements",
  TankStrongArmor: "Thermian Plating",
  TankSuperToxic: "Toxic Tank",
  TechrotConjunction: "Pile-On",
  AlchemicalShields: "Alchemical Invulnerability",
  DoubleTrouble: "Double Demolishers",
  DuoAssassination: "The Fragmented Two",
  EnemyLink: "Damage Link",
  EnvironmentalSystem: "Hazardous Areas",
  EximusGrenadiers: "Eximus Amphors",
  FragileNodes: "Unified Purpose",
  GrowingIncursion: "Fissure Cascade",
  HarshWords: "Barbed Glyphs",
  HungryPillars: "Radioactive Breakdown",
  InfiniteTide: "Relentless Tide",
  LostInTranslation: "Glyph Inflation",
  MisguidedInstructions: "Glyph Trap",
  NecramechActivation: "Necramech Influx",
  NecramechLockout: "Hostile Support",
  Reinforcements: "Coordinated Front",
  SameTeam: "Angelic Cohort",
  StickyFingers: "Engorged Gruzzlings",
  UnpoweredCapsules: "Parasitic Towers",
  VolatileGrenades: "Hazardous Goods",
  AcceleratedEnemies: "Bold Venture",
  AntiMaterialWeapons: "Commanding Culverins",
  ArcadeAutomata: "Arcade Automata",
  ArtilleryBeacons: "Artillery Beacons",
  BalloonFest: "Balloonfest",
  CompetitionSpillover: "Competitive Streak",
  Deflectors: "Fortified Foes",
  DrainingResiduals: "Devil's Bargain",
  EfervonFog: "Dense Fog",
  EmpoweredEnemies: "Proportional Resistance",
  EnemyElementalEnhancement: "Elemental Potency",
  ExplosiveCrawlers: "Explosive Potential",
  ExplosiveSummer: "Excessive Explosives",
  Scaldra: "Scaldra Speed Run",
  Techrot: "Techrot Speed Run",
  FallFog: "Foggy Fall",
  HeavyWarfare: "Heavy Warfare",
  HostileOvergrowth: "It's Alive",
  InfectedTechrot: "Corrupted Flesh",
  JadeSpring: "Jade Spirits",
  MagneticHounds: "Alluring Arcocanids",
  MeleeOnlyEnemies: "Close Quarters",
  MiasmiteHive: "Miasmite Swarm",
  MurmurIncursion: "Beyond The Wall",
  PointBlank: "Myopic Munitions",
  Quicksand: "Entanglement",
  RangedOnlyEnemies: "Ranged Engagements",
  RegeneratingEnemies: "Hostile Regeneration",
  RestrictedConsumables: "Delayed Supply",
  RestrictedRespawns: "Finality",
  SentientAdaptation: "Adaptive Aberrations",
  ShieldedFoes: "Bolstered Belligerents",
  Vanquisher: "Eximus Reinforcements",
  VoidAberration: "Vampyric Liminus",
  Voidburst: "Postmortal Surges",
  WinterFrost: "Thick Ice",
  AbilityLockout: "Powerless",
  AntiGuard: "Dropped Guard",
  Armorless: "Fractured Armor",
  ComboCountChance: "Dull Blades",
  Conductive: "Conductive",
  ContactDamage: "Secondary Wounds",
  DamageMomentum: "Terminal Velocity",
  DecayingFlesh: "Permanent Injury",
  EnergyStarved: "Constricted",
  Exhaustion: "Energy Exhaustion",
  ExposureCurse: "Exposure Curse",
  Framecurse: "Framecurse Syndrome",
  Gearless: "Gear Embargo",
  Knifestep: "Knifestep Syndrome",
  MaxAmmo: "Undersupplied",
  OperatorLockout: "Transference Distortion",
  OverSensitive: "Hypersensitive",
  Sanguine: "Sanguine Syndrome",
  ScarcityCurse: "Ammo Scarcity",
  ShieldDelay: "Lethargic Shields",
  Starvation: "Ammo Deficit",
  TimeDilation: "Abbreviated Abilities",
  Vampyri: "Vampyric Syndrome",
  VitalEnergy: "Concussive Drain",
  VoidEnergyOverload: "Ability Overload",
  Withering: "Untreatable",
  EMPBlackHole: "EMP Black Hole"
};

const DESCENDIA = {
  DT_BREAK_TARGETS: "Destroy Hologlobes",
  DT_LOOT_CREATURES: "Gruzzling Plunder",
  DT_ALCHEMY: "Alchemy",
  DT_INTERCEPTION: "Mobile Interception",
  DT_INFESTED_SALVAGE: "Infested Salvage",
  DT_SABOTAGE_HIVE: "Hive",
  DT_PROTOFRAME: "Protoframe room",
  DT_CAPTURE: "Capture",
  DT_MIMICS: "Plunder Roulette",
  DT_COLLECTION: "Void Flood",
  DT_BOSS: "Assassination",
  DT_EXTERMINATE: "Exterminate",
  DT_NETRACELLS: "Targeted Elimination",
  DT_SABOTAGE_DEFENSE: "Defense",
  DT_DEFENSE: "Defense",
  DT_EXCAVATION: "Excavation",
  DT_PRESURE_GAUGE: "Volatile",
  DT_UNIQUE: "Special challenge"
};

const INCARNON = {
  DualToxocyst: "Dual Toxocyst",
  DualIchor: "Dual Ichor",
  DualCleavers: "Dual Cleavers",
  DualKamas: "Dual Kamas",
  DualSkana: "Dual Skana",
  AckBrunt: "Ack & Brunt",
  Angstrum: "Angstrum",
  Anku: "Anku",
  Atomos: "Atomos",
  Boar: "Boar",
  Bo: "Bo",
  Boltor: "Boltor",
  Braton: "Braton",
  Bronco: "Bronco",
  Burston: "Burston",
  CeramicDagger: "Ceramic Dagger",
  Cestra: "Cestra",
  Dera: "Dera",
  Despair: "Despair",
  Dread: "Dread",
  DualToxocyst: "Dual Toxocyst",
  Furax: "Furax",
  Furis: "Furis",
  Gorgon: "Gorgon",
  Hate: "Hate",
  Kunai: "Kunai",
  Lato: "Lato",
  Latron: "Latron",
  Lex: "Lex",
  Magistar: "Magistar",
  Miter: "Miter",
  Mk1Braton: "Mk1-Braton",
  Mk1Furis: "Mk1-Furis",
  Mk1Kunai: "Mk1-Kunai",
  Mk1Paris: "Mk1-Paris",
  NamiSolo: "Nami Solo",
  Okina: "Okina",
  Paris: "Paris",
  Phenmor: "Phenmor",
  Sicarus: "Sicarus",
  Sibear: "Sibear",
  Skana: "Skana",
  Soma: "Soma",
  Strun: "Strun",
  Sybaris: "Sybaris",
  Torid: "Torid",
  Vasto: "Vasto",
  Viper: "Viper",
  Zylok: "Zylok",
  Felarx: "Felarx",
  Innodem: "Innodem",
  Laetum: "Laetum",
  Praedos: "Praedos",
  Phenmor: "Phenmor"
};

function mongoMs(value) {
  if (value == null) return null;
  if (typeof value === "number") return value < 1e12 ? value * 1000 : value;
  if (typeof value === "string" && /^\d+$/.test(value)) return mongoMs(Number(value));
  const inner = value.$date ?? value;
  if (inner && typeof inner === "object" && inner.$numberLong != null) return Number(inner.$numberLong);
  if (typeof inner === "number") return inner < 1e12 ? inner * 1000 : inner;
  const parsed = Date.parse(inner);
  return Number.isFinite(parsed) ? parsed : null;
}

function iso(ms) {
  return ms == null ? null : new Date(ms).toISOString();
}

function titleCasePath(path) {
  const last = String(path || "").split("/").filter(Boolean).pop() || "";
  return last
    .replace(/^(MPV|Prime)/, "")
    .replace(/(Weapon|SinglePack|DualPack|PowerSuit|SentinelPowerSuit)$/i, "")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/([A-Za-z])(\d)/g, "$1 $2")
    .replace(/\s+/g, " ")
    .trim();
}

function prettyChoice(name) {
  if (!name) return "";
  if (INCARNON[name]) return INCARNON[name];
  return String(name).replace(/([a-z])([A-Z])/g, "$1 $2");
}

function loadMaps() {
  try {
    return JSON.parse(readFileSync(MAPS, "utf8"));
  } catch {
    return { nodes: {}, regions: {} };
  }
}

function nodeLabel(maps, id) {
  const rec = maps.nodes && maps.nodes[id];
  if (!rec) return id || "Unknown node";
  return rec.planet ? `${rec.name} (${rec.planet})` : rec.name;
}

function missionName(code) {
  return MISSIONS[code] || String(code || "").replace(/^MT_/, "").replace(/_/g, " ").toLowerCase().replace(/^\w/, (c) => c.toUpperCase());
}

function named(map, code) {
  return map[code] || prettyChoice(String(code || "").replace(/^SORTIE_(BOSS|MODIFIER)_/, ""));
}

async function fetchWorldState() {
  if (process.env.WORLDSTATE_FILE) {
    return JSON.parse(readFileSync(process.env.WORLDSTATE_FILE, "utf8"));
  }
  const UA = "Mozilla/5.0 (compatible; WarframeLoadoutsLive/1.0; +https://anonymousx6x.github.io/warframe-loadouts/)";
  const errors = [];
  // Try Node fetch first (several attempts), then fall back to curl: the two
  // clients present different network fingerprints, and the world-state CDN
  // has refused one while serving the other from hosted runner IPs. Every
  // failure is logged so the Actions log shows exactly what the CDN answered.
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch(SOURCE, {
        headers: {
          Accept: "application/json,text/plain,*/*",
          "Accept-Language": "en-US,en;q=0.9",
          "User-Agent": UA
        },
        signal: AbortSignal.timeout(30000)
      });
      if (!res.ok) throw new Error("worldState HTTP " + res.status + " " + (await res.text()).slice(0, 200));
      return await res.json();
    } catch (err) {
      errors.push("fetch attempt " + attempt + ": " + (err && err.message));
      console.error(errors[errors.length - 1]);
      if (attempt < 3) await new Promise((r) => setTimeout(r, 2000 * attempt));
    }
  }
  try {
    const { execFile } = await import("node:child_process");
    const { promisify } = await import("node:util");
    const run = promisify(execFile);
    const { stdout } = await run("curl", [
      "-fsSL", "--max-time", "40",
      "-H", "Accept: application/json,text/plain,*/*",
      "-H", "Accept-Language: en-US,en;q=0.9",
      "-A", UA,
      SOURCE
    ], { maxBuffer: 32 * 1024 * 1024 });
    return JSON.parse(stdout);
  } catch (err) {
    errors.push("curl fallback: " + (err && err.message));
    console.error(errors[errors.length - 1]);
  }
  throw new Error("worldState fetch failed: " + errors.join(" | "));
}

async function fetchApiState() {
  const UA = "Mozilla/5.0 (compatible; WarframeLoadoutsLive/1.0; +https://anonymousx6x.github.io/warframe-loadouts/)";
  const errors = [];
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch(ALT_SOURCE, {
        headers: {
          Accept: "application/json",
          "Accept-Language": "en-US,en;q=0.9",
          "User-Agent": UA
        },
        signal: AbortSignal.timeout(30000)
      });
      if (!res.ok) throw new Error("community API HTTP " + res.status);
      return await res.json();
    } catch (err) {
      errors.push("api attempt " + attempt + ": " + (err && err.message));
      console.error(errors[errors.length - 1]);
      if (attempt < 3) await new Promise((r) => setTimeout(r, 2000 * attempt));
    }
  }
  try {
    const { execFile } = await import("node:child_process");
    const { promisify } = await import("node:util");
    const run = promisify(execFile);
    const { stdout } = await run("curl", [
      "-fsSL", "--max-time", "40",
      "-H", "Accept: application/json",
      "-H", "Accept-Language: en-US,en;q=0.9",
      "-A", UA,
      ALT_SOURCE
    ], { maxBuffer: 32 * 1024 * 1024 });
    return JSON.parse(stdout);
  } catch (err) {
    errors.push("api curl fallback: " + (err && err.message));
    console.error(errors[errors.length - 1]);
  }
  throw new Error("community API fetch failed: " + errors.join(" | "));
}

function syndicateExpiry(ws, tag) {
  const row = (ws.SyndicateMissions || []).find((s) => s.Tag === tag);
  return mongoMs(row && row.Expiry);
}

function cetusCycle(ws, nowMs) {
  const nightMs = 50 * 60 * 1000;
  const cycleMs = 150 * 60 * 1000;
  let nightEnd = syndicateExpiry(ws, "CetusSyndicate");
  if (!nightEnd || nightEnd <= nowMs) {
    const epoch = 1391992660 * 1000;
    const elapsed = ((nowMs - epoch) % cycleMs + cycleMs) % cycleMs;
    nightEnd = nowMs + (cycleMs - elapsed);
  }
  const untilNightEnd = nightEnd - nowMs;
  const isDay = untilNightEnd > nightMs;
  const expiry = isDay ? nightEnd - nightMs : nightEnd;
  return {
    place: "Plains of Eidolon / Cetus",
    state: isDay ? "Day" : "Night",
    next: isDay ? "Night" : "Day",
    expiry: iso(expiry),
    bountyExpiry: iso(nightEnd),
    href: "#activities"
  };
}

function vallisCycle(nowMs) {
  const start = Date.parse("2026-02-04T19:46:48Z");
  const loop = 1600000;
  const warm = 400000;
  const cold = loop - warm;
  const since = ((nowMs - start) % loop + loop) % loop;
  const toNextFull = loop - since;
  const isWarm = toNextFull > cold;
  const remain = isWarm ? toNextFull - cold : toNextFull;
  return {
    place: "Orb Vallis",
    state: isWarm ? "Warm" : "Cold",
    next: isWarm ? "Cold" : "Warm",
    expiry: iso(nowMs + remain),
    href: "#activities"
  };
}

function cambionCycle(cetus) {
  if (!cetus) return null;
  return {
    place: "Cambion Drift",
    state: cetus.state === "Day" ? "Fass" : "Vome",
    next: cetus.state === "Day" ? "Vome" : "Fass",
    expiry: cetus.expiry,
    href: "#activities"
  };
}

function duviriCycle(nowMs) {
  const moods = ["Sorrow", "Fear", "Joy", "Anger", "Envy"];
  const stateTime = 7200;
  const cycleTime = 36000;
  const nowSec = Math.floor(nowMs / 1000);
  const cycleDelta = (nowSec - 52) % cycleTime;
  const idx = Math.floor(cycleDelta / stateTime);
  const remain = stateTime - (cycleDelta % stateTime);
  return {
    place: "Duviri",
    state: moods[idx] || moods[0],
    next: moods[(idx + 1) % moods.length],
    expiry: iso((nowSec + remain) * 1000),
    href: "#activities/duviri-circuit"
  };
}

function groupFissures(rows, maps, storm) {
  const groups = {};
  for (const row of rows || []) {
    const exp = mongoMs(row.Expiry);
    if (exp && exp <= Date.now()) continue;
    const tier = TIERS[row.Modifier || row.ActiveMissionTier] || row.Modifier || row.ActiveMissionTier || "Unknown";
    const steel = storm ? false : !!row.Hard;
    const key = `${tier}|${steel ? "sp" : "normal"}`;
    if (!groups[key]) groups[key] = { tier, steelPath: steel, missions: [] };
    groups[key].missions.push({
      node: nodeLabel(maps, row.Node),
      nodeId: row.Node,
      mission: missionName(row.MissionType),
      expiry: iso(mongoMs(row.Expiry)),
      activation: iso(mongoMs(row.Activation))
    });
  }
  const order = ["Lith", "Meso", "Neo", "Axi", "Requiem", "Omnia"];
  return Object.values(groups).sort((a, b) => order.indexOf(a.tier) - order.indexOf(b.tier) || Number(a.steelPath) - Number(b.steelPath));
}

function translate(ws, maps) {
  const nowMs = Date.now();
  const sortie = (ws.Sorties || [])[0] || null;
  const archon = (ws.LiteSorties || [])[0] || null;
  const baro = (ws.VoidTraders || [])[0] || null;
  const vault = (ws.PrimeVaultTraders || [])[0] || null;
  const circuit = (ws.EndlessXpSchedule || [])[0] || null;
  const descent = (ws.Descents || [])[0] || null;
  const baroAct = mongoMs(baro && baro.Activation);
  const baroExp = mongoMs(baro && baro.Expiry);
  const baroHere = !!(baro && baroAct != null && baroExp != null && nowMs >= baroAct && nowMs < baroExp);
  const cetus = cetusCycle(ws, nowMs);

  const circuitChoices = {};
  for (const row of (circuit && circuit.CategoryChoices) || []) {
    circuitChoices[row.Category] = (row.Choices || []).map(prettyChoice);
  }

  const vaultItems = ((vault && vault.Manifest) || [])
    .map((item) => titleCasePath(item.ItemType))
    .filter((name) => /Prime|Pack/i.test(name))
    .slice(0, 12);

  return {
    source: SOURCE,
    fetchedAt: new Date().toISOString(),
    worldTime: iso(nowMs),
    buildLabel: ws.BuildLabel || "",
    version: String(ws.BuildLabel || "").split("/")[0] || "",
    sortie: sortie && {
      boss: named(BOSSES, sortie.Boss),
      bossId: sortie.Boss,
      activation: iso(mongoMs(sortie.Activation)),
      expiry: iso(mongoMs(sortie.Expiry)),
      href: "#activities/sortie",
      missions: (sortie.Variants || []).map((m) => ({
        mission: missionName(m.missionType),
        modifier: named(SORTIE_MODS, m.modifierType),
        node: nodeLabel(maps, m.node)
      }))
    },
    archonHunt: archon && {
      archon: named(BOSSES, archon.Boss),
      bossId: archon.Boss,
      activation: iso(mongoMs(archon.Activation)),
      expiry: iso(mongoMs(archon.Expiry)),
      href: "#activities/archon-hunt",
      missions: (archon.Missions || []).map((m) => ({
        mission: missionName(m.missionType),
        node: nodeLabel(maps, m.node)
      }))
    },
    baro: baro && {
      name: "Baro Ki'Teer",
      here: baroHere,
      status: baroHere ? "Here now" : "Arriving",
      relay: RELAYS[baro.Node] || nodeLabel(maps, baro.Node),
      node: baro.Node,
      activation: iso(baroAct),
      expiry: iso(baroExp),
      href: "#weekly",
      inventory: baroHere
        ? (baro.Manifest || []).slice(0, 24).map((item) => ({
            name: titleCasePath(item.ItemType),
            ducats: item.PrimePrice ?? null,
            credits: item.RegularPrice ?? null
          }))
        : []
    },
    primeResurgence: vault && {
      activation: iso(mongoMs(vault.Activation)),
      expiry: iso(mongoMs(vault.Expiry)),
      href: "#weekly",
      featured: vaultItems
    },
    circuit: circuit && {
      activation: iso(mongoMs(circuit.Activation)),
      expiry: iso(mongoMs(circuit.Expiry)),
      href: "#activities/duviri-circuit",
      normal: circuitChoices.EXC_NORMAL || [],
      steelPath: circuitChoices.EXC_HARD || []
    },
    fissures: groupFissures(ws.ActiveMissions, maps, false),
    voidStorms: groupFissures(ws.VoidStorms, maps, true),
    archimedea: (ws.Conquests || []).map((row) => ({
      name: row.Type === "CT_HEX" ? "Temporal Archimedea" : "Deep Archimedea",
      type: row.Type,
      activation: iso(mongoMs(row.Activation)),
      expiry: iso(mongoMs(row.Expiry)),
      href: row.Type === "CT_HEX" ? "#activities/temporal-archimedea" : "#activities/deep-archimedea",
      missions: (row.Missions || []).map((m) => ({
        faction: FACTIONS[m.faction] || m.faction,
        mission: missionName(m.missionType),
        deviations: (m.difficulties || []).map((d) => named(ARCHIMEDEA, d.deviation)),
        risks: [...new Set((m.difficulties || []).flatMap((d) => d.risks || []).map((r) => named(ARCHIMEDEA, r)))]
      })),
      personal: (row.Variables || []).map((v) => named(ARCHIMEDEA, v))
    })),
    descendia: descent && {
      activation: iso(mongoMs(descent.Activation)),
      expiry: iso(mongoMs(descent.Expiry)),
      href: "#activities/the-descendia",
      floors: (descent.Challenges || []).slice(0, 21).map((c) => ({
        floor: c.Index,
        type: DESCENDIA[c.Type] || prettyChoice(c.Type),
        challenge: prettyChoice(c.Challenge)
      }))
    },
    cycles: {
      cetus,
      vallis: vallisCycle(nowMs),
      cambion: cambionCycle(cetus),
      duviri: duviriCycle(nowMs)
    }
  };
}

function groupApiFissures(rows, storm) {
  const groups = {};
  for (const f of rows || []) {
    if (!!f.isStorm !== storm) continue;
    const exp = Date.parse(f.expiry);
    if (Number.isFinite(exp) && exp <= Date.now()) continue;
    const steel = storm ? false : !!f.isHard;
    const key = `${f.tier}|${steel ? "sp" : "normal"}`;
    if (!groups[key]) groups[key] = { tier: f.tier, tierNum: f.tierNum || 99, steelPath: steel, missions: [] };
    groups[key].missions.push({
      node: f.node || "",
      nodeId: "",
      mission: f.missionType || "",
      expiry: f.expiry || "",
      activation: f.activation || ""
    });
  }
  return Object.values(groups)
    .sort((a, b) => a.tierNum - b.tierNum || Number(a.steelPath) - Number(b.steelPath))
    .map((g) => ({ tier: g.tier, steelPath: g.steelPath, missions: g.missions }));
}

/* Same live.json shape as translate(), built from the community API's
   parsed payload. Used only when the official feed cannot be reached. */
function translateApi(api) {
  const nowMs = Date.now();
  const bossFull = (b) => ({ "Lech Kril": "Lieutenant Lech Kril", "Vay Hek": "Councilor Vay Hek", "Sargas Ruk": "General Sargas Ruk" }[b] || b || "");
  const vt = api.voidTrader || null;
  const baroHere = !!(vt && Date.parse(vt.activation) <= nowMs && nowMs < Date.parse(vt.expiry));
  const choices = {};
  for (const c of (api.duviriCycle && api.duviriCycle.choices) || []) choices[c.category] = c.choices || [];
  const weekStart = (() => {
    const d = new Date(nowMs);
    const sinceMon = (d.getUTCDay() + 6) % 7;
    return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - sinceMon, 0, 0, 0, 0);
  })();
  const featured = [];
  for (const it of (api.vaultTrader && api.vaultTrader.inventory) || []) {
    const name = String(it.item || "")
      .replace(/^M P V /, "")
      .replace(/ (Single|Dual) Pack$/, "")
      .replace(/ (Sidearm |Melee |Primary |Secondary )?Weapon$/, "")
      .replace(/ Sentinel Power Suit$/, "")
      .trim();
    if (name && !featured.includes(name)) featured.push(name);
    if (featured.length >= 12) break;
  }
  const cetusApi = api.cetusCycle || null;
  const cetusIsDay = cetusApi ? (cetusApi.isDay != null ? !!cetusApi.isDay : String(cetusApi.state).toLowerCase() === "day") : null;
  const moods = ["Sorrow", "Fear", "Joy", "Anger", "Envy"];
  const mood = api.duviriCycle ? String(api.duviriCycle.state || "").replace(/^\w/, (ch) => ch.toUpperCase()) : "";
  const moodIdx = moods.indexOf(mood);
  const vallisWarm = api.vallisCycle ? (api.vallisCycle.isWarm != null ? !!api.vallisCycle.isWarm : String(api.vallisCycle.state).toLowerCase() === "warm") : null;
  const cambionFass = api.cambionCycle ? String(api.cambionCycle.state || "").toLowerCase() === "fass" : null;

  return {
    source: ALT_SOURCE,
    fetchedAt: new Date().toISOString(),
    worldTime: api.timestamp || new Date(nowMs).toISOString(),
    buildLabel: api.buildLabel || "",
    version: String(api.buildLabel || "").split("/")[0] || "",
    sortie: api.sortie && {
      boss: bossFull(api.sortie.boss),
      bossId: "",
      activation: api.sortie.activation,
      expiry: api.sortie.expiry,
      href: "#activities/sortie",
      missions: (api.sortie.variants || []).map((v) => ({
        mission: v.missionType || "",
        modifier: v.modifier || "",
        node: v.node || ""
      }))
    },
    archonHunt: api.archonHunt && {
      archon: api.archonHunt.boss || "",
      bossId: "",
      activation: api.archonHunt.activation,
      expiry: api.archonHunt.expiry,
      href: "#activities/archon-hunt",
      missions: (api.archonHunt.missions || []).map((m) => ({
        mission: m.type || "",
        node: m.node || ""
      }))
    },
    baro: vt && {
      name: vt.character || "Baro Ki'Teer",
      here: baroHere,
      status: baroHere ? "Here now" : "Arriving",
      relay: vt.location || "",
      node: "",
      activation: vt.activation,
      expiry: vt.expiry,
      href: "#weekly",
      inventory: (vt.inventory || []).map((it) => ({
        name: it.item || "",
        ducats: it.ducats ?? null,
        credits: it.credits ?? null
      }))
    },
    primeResurgence: api.vaultTrader && {
      activation: api.vaultTrader.activation,
      expiry: api.vaultTrader.expiry,
      href: "#weekly",
      featured
    },
    circuit: (choices.normal || choices.hard) ? {
      activation: iso(weekStart),
      expiry: iso(weekStart + 7 * 24 * 60 * 60 * 1000),
      href: "#activities/duviri-circuit",
      normal: choices.normal || [],
      steelPath: choices.hard || []
    } : null,
    fissures: groupApiFissures(api.fissures, false),
    voidStorms: groupApiFissures(api.fissures, true),
    archimedea: (api.archimedeas || []).map((a) => {
      const type = String(a.typeKey || a.type || "").replace(/\s+/g, "");
      return {
        name: type === "CT_HEX" ? "Temporal Archimedea" : "Deep Archimedea",
        type,
        activation: a.activation,
        expiry: a.expiry,
        href: type === "CT_HEX" ? "#activities/temporal-archimedea" : "#activities/deep-archimedea",
        missions: (a.missions || []).map((m) => ({
          faction: m.faction || "",
          mission: m.missionType || "",
          deviations: m.deviation && m.deviation.name ? [m.deviation.name] : [],
          risks: (m.risks || []).map((r) => r.name || "").filter(Boolean)
        })),
        personal: (a.personalModifiers || []).map((p) => p.name || "").filter(Boolean)
      };
    }),
    descendia: api.descendia && {
      activation: api.descendia.activation,
      expiry: api.descendia.expiry,
      href: "#activities/the-descendia",
      floors: (api.descendia.challenges || []).map((c) => ({
        floor: c.index,
        type: DESCENDIA[c.typeKey] || String(c.typeKey || "").replace(/^DT_/, "").replace(/_/g, " "),
        challenge: c.challenge || ""
      }))
    },
    cycles: {
      cetus: cetusApi && {
        place: "Plains of Eidolon / Cetus",
        state: cetusIsDay ? "Day" : "Night",
        next: cetusIsDay ? "Night" : "Day",
        expiry: cetusApi.expiry,
        bountyExpiry: iso(Date.parse(cetusApi.expiry) + (cetusIsDay ? 50 * 60 * 1000 : 0)),
        href: "#activities"
      },
      vallis: api.vallisCycle && {
        place: "Orb Vallis",
        state: vallisWarm ? "Warm" : "Cold",
        next: vallisWarm ? "Cold" : "Warm",
        expiry: api.vallisCycle.expiry,
        href: "#activities"
      },
      cambion: api.cambionCycle && {
        place: "Cambion Drift",
        state: cambionFass ? "Fass" : "Vome",
        next: cambionFass ? "Vome" : "Fass",
        expiry: api.cambionCycle.expiry,
        href: "#activities"
      },
      duviri: api.duviriCycle && {
        place: "Duviri",
        state: mood,
        next: moodIdx >= 0 ? moods[(moodIdx + 1) % moods.length] : "",
        expiry: api.duviriCycle.expiry,
        href: "#activities/duviri-circuit"
      }
    }
  };
}

function stableString(obj) {
  return JSON.stringify(obj, null, 2) + "\n";
}

function comparable(obj) {
  const copy = JSON.parse(JSON.stringify(obj));
  delete copy.fetchedAt;
  if (copy.cycles) {
    // Cycle countdowns move every run; keep the rest of the feed as the change key
    // plus the current cycle state names so a state flip still writes.
    for (const key of Object.keys(copy.cycles)) {
      if (copy.cycles[key]) {
        delete copy.cycles[key].expiry;
        delete copy.cycles[key].bountyExpiry;
      }
    }
  }
  return JSON.stringify(copy);
}

async function main() {
  const maps = loadMaps();
  let live;
  if (process.env.LIVE_SOURCE === "api") {
    live = translateApi(await fetchApiState());
  } else {
    try {
      const ws = await fetchWorldState();
      live = translate(ws, maps);
    } catch (err) {
      console.error("official world state failed; falling back to the community API:", err && err.message);
      live = translateApi(await fetchApiState());
    }
  }
  const next = stableString(live);
  if (existsSync(OUT)) {
    try {
      const prev = JSON.parse(readFileSync(OUT, "utf8"));
      if (comparable(prev) === comparable(live) && prev.buildLabel === live.buildLabel) {
        console.log("live.json unchanged");
        return;
      }
    } catch {
      /* rewrite */
    }
  }
  writeFileSync(OUT, next);
  console.log("wrote", OUT, "build", live.buildLabel, "sortie", live.sortie && live.sortie.boss);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});


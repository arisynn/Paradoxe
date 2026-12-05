import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
import {
  RULES,
  generateParadoxLevel,
  solveParadox,
  generateMirrorLevel,
  solveMirror,
  simulateMirrorSlide,
} from './paradox-engine.js';

window.__PARADOX_ENGINE__ = {
  RULES,
  generateParadoxLevel,
  solveParadox,
  generateMirrorLevel,
  solveMirror,
  simulateMirrorSlide,
};

const SUPABASE_URL = 'https://subznresjngjzysicfiv.supabase.co';
const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_AwD4KZp4830rTbeE06fS-w_waGs6ts_';
const DEFAULT_HUB_URL = 'https://jorji-game.vercel.app';
const BOT_USERNAME = 'JorjiGameBot';
const APP_SHORT_NAME = 'play';

const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true },
});

function getWebApp() {
  const tg = window.Telegram && window.Telegram.WebApp;
  if (!tg) return null;
  if (tg.initData || (tg.initDataUnsafe && (tg.initDataUnsafe.user || tg.initDataUnsafe.start_param))) {
    return tg;
  }
  return null;
}

function initEcosystemIdentity() {
  const tg = getWebApp();
  const params = new URLSearchParams(window.location.search);

  let hubReturnUrl = DEFAULT_HUB_URL;
  const hubParam = params.get('hub');
  if (hubParam && /^https?:\/\//i.test(hubParam)) {
    hubReturnUrl = hubParam.replace(/\/$/, '');
    try { sessionStorage.setItem('jorji_eco_hub_url_v1', hubReturnUrl); } catch {}
  } else {
    try {
      const saved = sessionStorage.getItem('jorji_eco_hub_url_v1');
      if (saved && /^https?:\/\//i.test(saved)) hubReturnUrl = saved;
    } catch {}
  }

  let hubKey = (params.get('hub_key') || '').trim() || null;
  if (hubKey) {
    try { sessionStorage.setItem('jorji_eco_hub_key_v1', hubKey); } catch {}
  } else {
    try { hubKey = sessionStorage.getItem('jorji_eco_hub_key_v1'); } catch {}
  }

  const entryParam = params.get('entry');
  let launchedFromHub = false;
  if (entryParam === 'hub') {
    launchedFromHub = true;
    try { sessionStorage.setItem('jorji_eco_entry_v1', 'hub'); } catch {}
  } else if (entryParam === 'chat') {
    launchedFromHub = false;
    try { sessionStorage.setItem('jorji_eco_entry_v1', 'chat'); } catch {}
  } else if (hubParam && !params.get('tgWebAppStartParam')) {
    launchedFromHub = true;
  } else {
    try { launchedFromHub = sessionStorage.getItem('jorji_eco_entry_v1') === 'hub'; } catch {}
  }

  let user = null;
  if (tg) {
    try {
      tg.ready?.();
      tg.expand?.();
      tg.disableVerticalSwipes?.();
      tg.setHeaderColor?.('#FAF6F0');
      tg.setBackgroundColor?.('#FAF6F0');
    } catch {}

    const u = tg.initDataUnsafe?.user;
    if (u?.id) {
      const fullName = [u.first_name, u.last_name].filter(Boolean).join(' ').trim();
      user = {
        telegramId: u.id,
        displayName: (fullName || u.username || `TG-${u.id}`).slice(0, 24),
        username: u.username || null,
        avatarUrl: u.photo_url || null,
      };
      try { sessionStorage.setItem('jorji_eco_user_v1', JSON.stringify(user)); } catch {}
    }
  }

  if (!user) {
    const qTgId = params.get('hub_tg_id');
    const qName = (params.get('hub_name') || '').trim();
    const parsedId = qTgId && /^\d+$/.test(qTgId) ? Number(qTgId) : null;
    if (parsedId || qName || hubKey) {
      user = {
        telegramId: parsedId,
        displayName: (qName || params.get('hub_user') || (parsedId ? `TG-${parsedId}` : 'Player')).slice(0, 24),
        username: params.get('hub_user') || null,
        avatarUrl: params.get('hub_avatar') || null,
      };
      try { sessionStorage.setItem('jorji_eco_user_v1', JSON.stringify(user)); } catch {}
    } else {
      try {
        const cached = sessionStorage.getItem('jorji_eco_user_v1');
        if (cached) user = JSON.parse(cached);
      } catch {}
    }
  }

  if (user?.telegramId) {
    hubKey = `tg-${user.telegramId}`;
  }
  const qMode = (params.get('mode') || '').toLowerCase();
  const initialMode = qMode === 'mirror' ? 'mirror' : qMode === 'paradox' ? 'paradox' : null;
  const autostart = params.get('autostart') === '1';

  return { isTelegram: Boolean(tg), tg, user, hubKey, hubReturnUrl, launchedFromHub, initialMode, autostart };
}

const eco = initEcosystemIdentity();
window.__JORJI_ECO__ = eco;

async function ensureSignedIn() {
  const { data: sessionData } = await supabase.auth.getSession();
  if (sessionData.session?.user?.id) return sessionData.session.user.id;
  const { data, error } = await supabase.auth.signInAnonymously();
  if (error || !data.user?.id) throw new Error(error?.message || 'Auth gagal');
  return data.user.id;
}

function getIdentityPayload() {
  return {
    p_display_name: (eco.user?.displayName || window.playerName || 'Player').slice(0, 24),
    p_telegram_id: eco.user?.telegramId ?? null,
    p_username: eco.user?.username ?? null,
    p_avatar_url: eco.user?.avatarUrl ?? null,
    p_hub_key: eco.hubKey ?? null,
  };
}

let activeBackHandler = null;
window.jorjiBindBackButton = function (screenName) {
  const bb = eco.tg?.BackButton;
  if (!bb) return;
  try {
    if (activeBackHandler) {
      bb.offClick?.(activeBackHandler);
      activeBackHandler = null;
    }
    if (screenName === 'menu') {
      if (eco.launchedFromHub) {
        activeBackHandler = () => window.jorjiGoHub('arcade');
        bb.show?.();
        bb.onClick?.(activeBackHandler);
      } else {
        bb.hide?.();
      }
    } else if (screenName === 'game' || screenName === 'mirror' || screenName === 'forge' || screenName === 'tutorial') {
      activeBackHandler = () => {
        if (screenName === 'tutorial' && window.stopTutorial) window.stopTutorial();
        else if (window.returnToMenu) window.returnToMenu();
        else if (window.switchScreen) window.switchScreen('menu');
      };
      bb.show?.();
      bb.onClick?.(activeBackHandler);
    }
  } catch {}
};

window.jorjiGoHub = function (tab = 'arcade') {
  const target = new URL(eco.hubReturnUrl || DEFAULT_HUB_URL);
  target.searchParams.set('from_game', '1');
  if (tab && tab !== 'arcade') target.searchParams.set('tab', tab);
  if (eco.hubKey) target.searchParams.set('hub_key', eco.hubKey);
  if (eco.user?.telegramId) target.searchParams.set('hub_tg_id', String(eco.user.telegramId));
  if (eco.user?.displayName || window.playerName) {
    target.searchParams.set('hub_name', eco.user?.displayName || window.playerName);
  }
  if (eco.user?.username) target.searchParams.set('hub_user', eco.user.username);
  if (eco.user?.avatarUrl) target.searchParams.set('hub_avatar', eco.user.avatarUrl);
  window.location.assign(target.toString());
};

window.jorjiShareScore = function (lvl, stars) {
  const url = `https://t.me/${BOT_USERNAME}/${APP_SHORT_NAME}?startapp=paradoxe`;
  const name = eco.user?.displayName || window.playerName || 'Aku';
  const text = `${name} baru aja tembus Level ${lvl} (${stars} Bintang) di Pastel Paradox! Berani adu otak?`;

  if (eco.tg?.openTelegramLink) {
    const shareUrl = `https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`;
    eco.tg.openTelegramLink(shareUrl);
    return;
  }
  if (navigator.share) {
    navigator.share({ title: 'Pastel Paradox · JorjiGame', text, url }).catch(() => {});
    return;
  }
  navigator.clipboard?.writeText(`${text}\n${url}`).then(
    () => window.showToast?.('Link tantangan disalin!'),
    () => window.showToast?.('Gagal menyalin link.'),
  );
};

window.jorjiFetchLeaderboard = async function (mode = 'paradox') {
  const isMirror = mode === 'mirror';
  let query = supabase
    .from('paradoxe_profiles')
    .select(
      'id, display_name, avatar_url, level, classic_level, classic_stars, classic_steps, mirror_level, mirror_stars, mirror_steps, total_stars, total_steps, total_hints',
    );

  if (isMirror) {
    query = query
      .or('mirror_level.gt.1,mirror_stars.gt.0')
      .order('mirror_level', { ascending: false })
      .order('mirror_stars', { ascending: false })
      .order('mirror_steps', { ascending: true })
      .order('total_hints', { ascending: true });
  } else {
    query = query
      .order('classic_level', { ascending: false })
      .order('classic_stars', { ascending: false })
      .order('classic_steps', { ascending: true })
      .order('total_hints', { ascending: true });
  }

  const { data, error } = await query.limit(10);
  if (error || !data) throw new Error(error?.message || 'Gagal memuat klasemen');

  return data.map((p) => ({
    id: p.id,
    name: p.display_name,
    avatarUrl: p.avatar_url,
    level: Number(isMirror ? (p.mirror_level || 1) : (p.classic_level || p.level || 1)),
    totalStars: Number(isMirror ? (p.mirror_stars || 0) : (p.classic_stars ?? p.total_stars ?? 0)),
    totalSteps: Number(isMirror ? (p.mirror_steps || 0) : (p.classic_steps ?? p.total_steps ?? 0)),
    totalHints: Number(p.total_hints || 0),
    mode: isMirror ? 'mirror' : 'paradox',
  }));
};

window.jorjiSyncProgress = async function (payload) {
  if (!eco.user?.telegramId) return null;
  await ensureSignedIn();
  const { data, error } = await supabase.rpc('record_paradoxe_progress', {
    p_level: Number(payload.level) || 1,
    p_total_stars: Number(payload.stars) || 0,
    p_total_steps: Number(payload.steps) || 0,
    p_total_hints: Number(payload.hintsUsed) || 0,
    p_hint_balance: Number.isFinite(Number(payload.hintBalance)) ? Number(payload.hintBalance) : 3,
    p_completed_levels: payload.completedLevels || {},
    ...getIdentityPayload(),
  });
  if (error) throw error;
  return data;
};

async function bootParadoxeEcosystem() {
  // Show/hide Hub pill according to Chat-First vs Hub-First rule
  const hubBtn = document.getElementById('hub-back-btn');
  if (hubBtn) {
    hubBtn.classList.toggle('hidden', !eco.launchedFromHub);
  }

  // Hydrate identity immediately without PIN/Login prompt
  if (eco.user?.displayName) {
    window.playerName = eco.user.displayName;
    window.playerId = eco.user.telegramId ? `tg_${eco.user.telegramId}` : (eco.hubKey || 'jorji_player');
    window.playerPin = '0000';
  } else if (!window.playerName) {
    window.playerName = 'Player';
    window.playerId = eco.hubKey || `px_${Math.random().toString(36).slice(2, 10)}`;
    window.playerPin = '0000';
  }

  const avImg = document.getElementById('player-avatar-img');
  if (avImg && eco.user?.avatarUrl) {
    avImg.src = eco.user.avatarUrl;
    avImg.classList.remove('hidden');
  }
  window.updateMenuStats?.();
  window.jorjiBindBackButton('menu');

  try {
    if (eco.user?.telegramId) {
      await ensureSignedIn();
      const { data: synced } = await supabase.rpc('upsert_paradoxe_profile', getIdentityPayload());
      if (synced) {
        window.playerName = synced.display_name || window.playerName;
        if (synced.avatar_url && avImg) {
          avImg.src = synced.avatar_url;
          avImg.classList.remove('hidden');
        }
        // Merge cloud progress with local progress (keep highest unlocked level & best stars)
        const cloudCompleted = synced.completed_levels && typeof synced.completed_levels === 'object' ? synced.completed_levels : {};
        const merged = { ...(window.completedLevels || {}) };
        for (const [k, v] of Object.entries(cloudCompleted)) {
          const local = merged[k];
          if (!local || (v?.stars || 0) > (local.stars || 0)) {
            merged[k] = v;
          }
        }
        window.completedLevels = merged;
        window.highestLvl = Math.max(Number(window.highestLvl || 1), Number(synced.level || 1));
        window.totalStars = Math.max(
          Number(synced.total_stars || 0),
          Object.values(merged).reduce((sum, l) => sum + (Number(l?.stars) || 0), 0),
        );
        window.totalSteps = Math.max(
          Number(synced.total_steps || 0),
          Object.values(merged).reduce((sum, l) => sum + (Number(l?.steps) || 0), 0),
        );
        window.totalHints = Math.max(Number(window.totalHints || 0), Number(synced.total_hints || 0));
        if (Number.isFinite(Number(synced.hint_balance))) {
          window.hintBalance = Math.max(Number(window.hintBalance || 0), Number(synced.hint_balance));
        }
        window.saveLocalAccount?.();
        window.updateMenuStats?.();
      }
    }
    window.fetchLeaderboard?.();
  } catch (err) {
    console.warn('[JorjiBridge] Offline fallback:', err);
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => void bootParadoxeEcosystem());
} else {
  void bootParadoxeEcosystem();
}

/* FlexUp 3.0 enhancements — push-up only, backwards-compatible with IronPull-era data. */
(function () {
  'use strict';

  const CACHE_PREFIX = 'flexup_cache_v3_';
  const QUEUE_PREFIX = 'flexup_queue_v3_';
  const DAYS_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const DAYS_KA = ['კვი', 'ორშ', 'სამ', 'ოთხ', 'ხუთ', 'პარ', 'შაბ'];
  let reminderTimer = null;
  let lastNetworkState = navigator.onLine;

  function defaultTrainingPlan() {
    return { days: [1, 3, 5], sets: 3, repsPerSet: 10, dailyTarget: Number(S.user && S.user.target) || 30 };
  }

  function getPlan() {
    if (!S.user) return defaultTrainingPlan();
    const p = S.user.trainingPlan || S.trainingPlan || {};
    return {
      days: Array.isArray(p.days) ? p.days.map(Number).filter(n => n >= 0 && n <= 6) : [1, 3, 5],
      sets: Math.min(10, Math.max(1, Number(p.sets) || 3)),
      repsPerSet: Math.min(100, Math.max(1, Number(p.repsPerSet) || 10)),
      dailyTarget: Math.min(1000, Math.max(1, Number(p.dailyTarget) || Number(S.user.target) || 30))
    };
  }

  function levelInfo(xpValue) {
    const xp = Math.max(0, Number(xpValue) || 0);
    const level = Math.floor(Math.sqrt(xp / 100)) + 1;
    const currentFloor = (level - 1) ** 2 * 100;
    const nextFloor = level ** 2 * 100;
    return {
      level,
      progress: Math.min(100, Math.round(((xp - currentFloor) / (nextFloor - currentFloor)) * 100)),
      current: xp - currentFloor,
      needed: nextFloor - currentFloor,
      nextAt: nextFloor
    };
  }

  // Before v3, FlexUp stored workouts as { type:'workout', sets, total, timestamp }
  // without an exercise field. The Georgian UI labelled those reps as აჯიმანიები,
  // so keep them in the Push-Up history for backwards compatibility. Do not
  // rewrite the Firebase records; only interpret the old shape when reading it.
  function isLegacyWorkout(entry) {
    return !!(entry && entry.type === 'workout' && !entry.exercise);
  }

  function isPushUpEntry(entry) {
    return !!(entry && entry.type === 'workout' &&
      (entry.exercise === 'pushups' || isLegacyWorkout(entry)));
  }

  function pushUpLogs() {
    return Object.entries(S.logs || {}).filter(([, entry]) => isPushUpEntry(entry));
  }

  function pushUpTotal() {
    return pushUpLogs().reduce((sum, [, entry]) => sum + (Number(entry.total) || 0), 0);
  }

  function legacyTotal() {
    // Explicitly tagged non-Push-Up records are kept separate and are not counted.
    return Object.entries(S.logs || {}).filter(([, entry]) =>
      entry && entry.type === 'workout' && entry.exercise && entry.exercise !== 'pushups'
    ).reduce((sum, [, entry]) => sum + (Number(entry.total) || 0), 0);
  }

  function legacyWorkoutCount() {
    return Object.values(S.logs || {}).filter(isLegacyWorkout).length;
  }

  function bestPushUpSet() {
    return pushUpLogs().reduce((best, [, entry]) => {
      const sets = Array.isArray(entry.sets) ? entry.sets : [];
      return Math.max(best, ...sets.map(set => Number(typeof set === 'number' ? set : set.reps) || 0));
    }, 0);
  }

  function weekPushUpTotal() {
    let total = 0;
    for (let i = 0; i < 7; i++) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const entry = S.logs[fmt(d)];
      if (isPushUpEntry(entry)) total += Number(entry.total) || 0;
    }
    return total;
  }

  function safeJsonParse(value, fallback) {
    try { return value ? JSON.parse(value) : fallback; } catch (_) { return fallback; }
  }

  function cacheSnapshot() {
    if (!S.uid || !S.user) return;
    const userCopy = { ...S.user };
    // Large uploaded avatar images are already stored safely in Firebase; don't risk localStorage quota.
    if (typeof userCopy.avatarImg === 'string' && userCopy.avatarImg.length > 180000) delete userCopy.avatarImg;
    try {
      localStorage.setItem(CACHE_PREFIX + S.uid, JSON.stringify({
        user: userCopy,
        logs: S.logs || {},
        friends: S.friends || {},
        quests: S.quests || [],
        cachedAt: Date.now()
      }));
    } catch (error) {
      console.warn('FlexUp local cache could not be saved:', error);
    }
  }

  function restoreSnapshot() {
    if (!S.uid) return false;
    const cached = safeJsonParse(localStorage.getItem(CACHE_PREFIX + S.uid), null);
    if (!cached || !cached.user) return false;
    S.user = cached.user;
    S.logs = cached.logs || {};
    S.friends = cached.friends || {};
    S.quests = cached.quests || [];
    S.inventory = cached.user.inventory || [];
    S.equippedTheme = cached.user.equippedTheme || null;
    S.equippedTitle = cached.user.equippedTitle || null;
    S.equippedFrame = cached.user.equippedFrame || null;
    S.unlockedAchievements = new Set(cached.user.unlockedAchievements || []);
    S.trainingPlan = cached.user.trainingPlan || defaultTrainingPlan();
    applyEquippedTheme();
    return true;
  }

  function queueKey() { return QUEUE_PREFIX + S.uid; }

  function readQueue() {
    return safeJsonParse(localStorage.getItem(queueKey()), {});
  }

  function saveQueue(queue) {
    try { localStorage.setItem(queueKey(), JSON.stringify(queue)); }
    catch (error) { console.error('FlexUp could not persist offline changes:', error); }
  }

  function queueWrite(path, method, value) {
    const queue = readQueue();
    queue[path] = { method, value: value === undefined ? null : value, queuedAt: Date.now() };
    saveQueue(queue);
    cacheSnapshot();
  }

  function clearQueuedPath(path) {
    const queue = readQueue();
    if (queue[path]) {
      delete queue[path];
      saveQueue(queue);
    }
  }

  function writeFlexUpValue(path, method, value) {
    if (!S.uid) return Promise.resolve(false);
    if (!navigator.onLine) {
      queueWrite(path, method, value);
      return Promise.resolve(false);
    }
    const ref = db.ref(path);
    let operation;
    if (method === 'remove') operation = ref.remove();
    else if (method === 'update') operation = ref.update(value);
    else operation = ref.set(value);
    return operation.then(() => {
      clearQueuedPath(path);
      cacheSnapshot();
      return true;
    }).catch(error => {
      const networkFailure = !navigator.onLine || /network|disconnected|unavailable|timeout/i.test(String(error && (error.code || error.message)));
      if (networkFailure) {
        queueWrite(path, method, value);
        return false;
      }
      console.error('FlexUp database write failed:', path, error);
      if (typeof showToast === 'function') showToast(LANGSEL === 'ka' ? 'სინქრონიზაცია ვერ მოხერხდა' : 'Could not sync this change', '⚠️');
      return false;
    });
  }

  async function syncPendingWrites() {
    if (!S.uid || !navigator.onLine) return;
    const queue = readQueue();
    const entries = Object.entries(queue).sort((a, b) => (a[1].queuedAt || 0) - (b[1].queuedAt || 0));
    for (const [path, item] of entries) {
      try {
        const ref = db.ref(path);
        if (item.method === 'remove') await ref.remove();
        else if (item.method === 'update') await ref.update(item.value || {});
        else await ref.set(item.value);
        const latest = readQueue();
        if (latest[path] && latest[path].queuedAt === item.queuedAt) {
          delete latest[path];
          saveQueue(latest);
        }
      } catch (error) {
        console.warn('FlexUp pending sync paused:', path, error);
        break;
      }
    }
    cacheSnapshot();
    updateSyncIndicator();
  }

  function updateSyncIndicator() {
    const el = document.getElementById('flexup-sync-indicator');
    if (!el) return;
    const pending = Object.keys(readQueue()).length;
    if (!navigator.onLine) {
      el.textContent = LANGSEL === 'ka' ? 'ოფლაინ • ჩანაწერები შეინახება მოწყობილობაზე' : 'Offline • changes saved on this device';
      el.className = 'fu-sync fu-offline';
    } else if (pending) {
      el.textContent = LANGSEL === 'ka' ? `სინქრონიზაცია ელოდება (${pending})` : `Waiting to sync (${pending})`;
      el.className = 'fu-sync fu-pending';
    } else {
      el.textContent = LANGSEL === 'ka' ? 'სინქრონიზებულია' : 'All changes synced';
      el.className = 'fu-sync fu-online';
    }
  }

  // Replace the original profile writer with a partial update. Never write the role field here.
  saveUserToFirebase = function () {
    if (!S.uid || !S.user) return;
    S.user.trainingPlan = getPlan();
    const payload = {
      name: S.user.name,
      age: S.user.age,
      goalDays: S.user.goalDays,
      target: S.user.target,
      quote: S.user.quote,
      avatar: S.user.avatar,
      avatarImg: S.user.avatarImg || null,
      startDate: S.user.startDate,
      goalStartDate: S.user.goalStartDate || S.user.startDate || todayStr(),
      goalStartedAt: Number(S.user.goalStartedAt) || null,
      xp: S.user.xp || 0,
      inventory: S.inventory || [],
      equippedTheme: S.equippedTheme || null,
      equippedTitle: S.equippedTitle || null,
      equippedFrame: S.equippedFrame || null,
      status: S.user.status || '',
      journal: S.user.journal || '',
      unlockedAchievements: Array.from(S.unlockedAchievements || []),
      trainingPlan: S.user.trainingPlan,
      notificationSettings: S.user.notificationSettings || null
    };
    cacheSnapshot();
    // Write only named child paths so the hardened RTDB rules can authorize each field.
    Object.entries(payload).forEach(([field, value]) => {
      writeFlexUpValue('users/' + S.uid + '/' + field, 'set', value);
    });
  };

  saveLogsToFirebase = function (dateStr) {
    if (!S.uid) return;
    const dates = dateStr ? [dateStr] : Object.keys(S.logs || {});
    dates.forEach(date => {
      if (Object.prototype.hasOwnProperty.call(S.logs, date)) {
        writeFlexUpValue('users/' + S.uid + '/logs/' + date, 'set', S.logs[date]);
      }
    });
    cacheSnapshot();
  };

  // Restore cached state when the network is unavailable; server state remains authoritative online.
  syncFromFirebase = async function () {
    if (!S.uid) return;
    try {
      const snap = await userRef().once('value');
      const val = snap.val();
      if (!val) {
        document.getElementById('ob').classList.remove('hidden');
        updateStaticText();
        return;
      }
      S.user = val;
      S.logs = val.logs || {};
      S.friends = val.friends || {};
      S.user.xp = Number(S.user.xp) || 0;
      S.inventory = Array.isArray(val.inventory) ? val.inventory : [];
      S.equippedTheme = val.equippedTheme || null;
      S.equippedTitle = val.equippedTitle || null;
      S.equippedFrame = val.equippedFrame || null;
      S.unlockedAchievements = new Set(val.unlockedAchievements || []);
      S.trainingPlan = val.trainingPlan || defaultTrainingPlan();
      S.user.trainingPlan = S.trainingPlan;
      applyEquippedTheme();

      try {
        const qSnap = await questsRef().once('value');
        S.quests = qSnap.val() || [];
      } catch (_) {
        S.quests = [];
      }

      // Existing achievements are recognized without retroactively granting XP.
      let changed = false;
      getAchievements().forEach(a => {
        if (a.unlocked && !S.unlockedAchievements.has(a.id)) {
          S.unlockedAchievements.add(a.id);
          changed = true;
        }
      });
      cacheSnapshot();
      if (changed) saveUserToFirebase();
      updateQuests();
      document.getElementById('ob').classList.add('hidden');
      render(S.curPage || 'home');
      flushQueuedWritesSoon();
    } catch (error) {
      console.warn('FlexUp online load failed; trying local cache:', error);
      if (restoreSnapshot()) {
        document.getElementById('auth-screen').classList.add('hidden');
        document.getElementById('ob').classList.add('hidden');
        render(S.curPage || 'home');
        updateSyncIndicator();
      } else {
        showToast(LANGSEL === 'ka' ? 'მონაცემების ჩამოტვირთვა ვერ მოხერხდა' : 'Could not load your data', '⚠️');
      }
      flushQueuedWritesSoon();
    }
  };

  function flushQueuedWritesSoon() {
    window.setTimeout(() => syncPendingWrites(), 300);
  }

  // Preserve and display legacy workout calendar entries without mutating their stored shape.
  function showHistoricalWorkout(dateStr, entry) {
    const ka = LANGSEL === 'ka';
    const dateLabel = new Date(dateStr + 'T12:00:00').toLocaleDateString(ka ? 'ka-GE' : 'en-US', {
      weekday: 'long', year: 'numeric', month: 'long', day: 'numeric'
    });
    const sets = Array.isArray(entry.sets) ? entry.sets : [];
    const setRows = sets.length
      ? sets.map((set, index) => {
          const reps = Number(typeof set === 'number' ? set : set && set.reps) || 0;
          return `<div class="fu-history-set"><span>${ka ? 'სეტი' : 'SET'} ${index + 1}</span><strong>${reps.toLocaleString()} ${ka ? 'გამეორება' : 'reps'}</strong></div>`;
        }).join('')
      : `<div class="fu-history-set"><span>${ka ? 'შენახული ჯამი' : 'RECORDED TOTAL'}</span><strong>${(Number(entry.total) || 0).toLocaleString()} ${ka ? 'გამეორება' : 'reps'}</strong></div>`;
    const time = Number(entry.timestamp) > 0 ? formatTime(entry.timestamp) : '';
    const note = entry.note ? `<p class="fu-history-note">${escapeHtml(entry.note)}</p>` : '';
    const isLegacyPushUp = isLegacyWorkout(entry);
    const readOnlyCopy = isLegacyPushUp
      ? (ka ? 'ეს ჩანაწერი ძველი FlexUp ვერსიიდანაა. წინა ქართულ ინტერფეისში ის აჯიმანიებად ინახებოდა, ამიტომ საერთო Push-Up ისტორიაში ჩავთვალეთ. ორიგინალი Firebase ჩანაწერი უცვლელია.' : 'This entry is from an earlier FlexUp version. The previous Georgian interface recorded this activity as push-ups, so it is included in Push-Up history. The original Firebase record is unchanged.')
      : (ka ? 'ეს ჩანაწერი სხვა ტიპის ვარჯიშად არის მონიშნული. ის შენახულია, მაგრამ ამ Push-Up აპის სტატისტიკაში არ ითვლება.' : 'This record is tagged as another exercise type. It is preserved but excluded from this Push-Up app’s statistics.');
    document.getElementById('modal-body').innerHTML = `
      <div class="fu-history-modal">
        <div class="fu-history-kicker">${ka ? 'შენახული ისტორია' : 'SAVED HISTORY'}</div>
        <h2>${ka ? 'ძველი ვარჯიში' : 'Historical workout'}</h2>
        <p class="fu-history-date">${escapeHtml(dateLabel)}${time ? ` · ${escapeHtml(time)}` : ''}</p>
        <div class="fu-history-total"><small>${ka ? 'სულ გამეორება' : 'TOTAL REPS'}</small><strong>${(Number(entry.total) || 0).toLocaleString()}</strong></div>
        <div class="fu-history-sets">${setRows}</div>
        ${note}
        <p class="fu-history-readonly">${readOnlyCopy} ${ka ? 'ჩანაწერი მხოლოდ ნახვის რეჟიმშია, რათა თავდაპირველი მონაცემები დაცული დარჩეს.' : 'This entry is read-only to protect the original data.'}</p>
        <button class="btn btn-gold" onclick="hideModal()">${ka ? 'დახურვა' : 'Close'}</button>
      </div>`;
    showModal();
  }

  openLog = function (dateStr) {
    S.logDate = dateStr;
    const existing = S.logs[dateStr];
    // Older v1/v2 entries have no exercise tag; display them read-only instead of blocking the tap.
    if (isLegacyWorkout(existing) || (existing && existing.type === 'workout' && existing.exercise !== 'pushups')) {
      showHistoricalWorkout(dateStr, existing);
      return;
    }
    S.modalNote = existing && existing.note ? existing.note : '';
    if (existing && existing.type === 'workout') {
      const sets = existing.sets || [];
      S.modalSets = sets.map(set => {
        if (typeof set === 'number') return { reps: set, done: true, time: existing.timestamp || null };
        return { reps: Number(set.reps) || 0, done: true, time: set.time || null };
      });
      if (!S.modalSets.length) S.modalSets = [{ reps: 10, done: false, time: null }];
    } else {
      const plan = getPlan();
      S.modalSets = Array.from({ length: plan.sets }, () => ({ reps: plan.repsPerSet, done: false, time: null }));
    }
    renderModalSets();
    showModal();
  };

  const baseRenderModalSets = renderModalSets;
  renderModalSets = function () {
    baseRenderModalSets();
    const body = document.getElementById('modal-body');
    if (!body || document.getElementById('flexup-session-note')) return;
    const note = document.createElement('div');
    note.className = 'fu-session-note';
    note.innerHTML = `<label for="flexup-session-note">${LANGSEL === 'ka' ? 'ვარჯიშის შენიშვნა (არასავალდებულო)' : 'Session note (optional)'}</label><textarea id="flexup-session-note" maxlength="240" placeholder="${LANGSEL === 'ka' ? 'როგორ ჩაიარა ვარჯიშმა?' : 'How did the session feel?'}"></textarea>`;
    const sets = document.getElementById('sets-wrap');
    if (sets) sets.before(note); else body.appendChild(note);
    const input = document.getElementById('flexup-session-note');
    input.value = S.modalNote || '';
    input.addEventListener('input', () => { S.modalNote = input.value.slice(0, 240); });
  };

  saveWorkout = function () {
    const done = (S.modalSets || []).filter(set => set.done && Number(set.reps) > 0 && Number(set.reps) <= 500);
    if (!done.length) return alert(t('check_at_least_one'));
    const setsToStore = done.map(set => ({ reps: Math.round(Number(set.reps)), time: set.time || null }));
    const total = setsToStore.reduce((sum, set) => sum + set.reps, 0);
    const existing = S.logs[S.logDate];
    if (isLegacyWorkout(existing) || (existing && existing.type === 'workout' && existing.exercise && existing.exercise !== 'pushups')) {
      alert(LANGSEL === 'ka' ? 'ძველი ჩანაწერი დაცულია და ვერ გადაიწერება.' : 'This historical entry is protected and cannot be overwritten.');
      return;
    }
    const oldTotal = existing && existing.type === 'workout' ? (Number(existing.total) || 0) : 0;
    S.logs[S.logDate] = {
      type: 'workout',
      exercise: 'pushups',
      schemaVersion: 2,
      sets: setsToStore,
      total,
      note: (S.modalNote || '').trim(),
      timestamp: Date.now()
    };
    saveLogsToFirebase(S.logDate);
    const xpDelta = Math.floor(total / 5) - Math.floor(oldTotal / 5);
    if (xpDelta) addXP(xpDelta);
    checkQuestCompletion();
    checkDailyGoal();
    checkAchievements();
    hideModal();
    render(S.curPage);
    showToast(t('toast_logged'), '💪');
  };

  const baseSaveRest = saveRest;
  saveRest = function (dateStr) {
    const existing = S.logs[dateStr];
    if (isLegacyWorkout(existing) || (existing && existing.type === 'workout' && existing.exercise && existing.exercise !== 'pushups')) {
      alert(LANGSEL === 'ka' ? 'ძველი ვარჯიშის ჩანაწერი დაცულია და დასვენების დღით ვერ ჩანაცვლდება.' : 'This historical workout is protected and cannot be replaced with a rest day.');
      return;
    }
    return baseSaveRest(dateStr);
  };

  deleteLog = function () {
    const date = S.logDate;
    const existing = S.logs[date];
    if (existing && existing.type === 'workout' && existing.exercise !== 'pushups') {
      alert(LANGSEL === 'ka'
        ? 'ძველი ჩანაწერი დაცულია და ამ ვერსიიდან ვერ წაიშლება.'
        : 'This historical entry is protected and cannot be deleted from this version.');
      return;
    }
    if (!confirm(t('remove_log') + '?')) return;
    if (existing && existing.type === 'workout') {
      const xpToRemove = Math.floor((Number(existing.total) || 0) / 5);
      S.user.xp = Math.max(0, (S.user.xp || 0) - xpToRemove);
      saveUserToFirebase();
    }
    delete S.logs[date];
    writeFlexUpValue('users/' + S.uid + '/logs/' + date, 'remove');
    cacheSnapshot();
    hideModal();
    render(S.curPage);
  };

  // Push-Up achievements include historical untyped reps for continuity with the earlier Georgian UI.
  const baseAchievements = getAchievements;
  getAchievements = function () {
    const list = baseAchievements();
    const reps = pushUpTotal();
    const workouts = pushUpLogs().length;
    const ka = LANGSEL === 'ka';
    list.push(
      { id: 'pushup100', icon: '💪', name: ka ? '100 აჯიმანია' : '100 Push-Ups', desc: ka ? 'დააგროვე 100 აჯიმანია' : 'Log 100 push-ups', max: 100, current: Math.min(reps, 100), unlocked: reps >= 100, xp: 20 },
      { id: 'pushup500', icon: '🔥', name: ka ? '500 აჯიმანია' : '500 Push-Ups', desc: ka ? 'დააგროვე 500 აჯიმანია' : 'Log 500 push-ups', max: 500, current: Math.min(reps, 500), unlocked: reps >= 500, xp: 60 },
      { id: 'pushup1000', icon: '🏅', name: ka ? '1000 აჯიმანია' : '1,000 Push-Ups', desc: ka ? 'დააგროვე 1000 აჯიმანია' : 'Log 1,000 push-ups', max: 1000, current: Math.min(reps, 1000), unlocked: reps >= 1000, xp: 120 },
      { id: 'pushupSessions10', icon: '📅', name: ka ? '10 ვარჯიში' : '10 Push-Up Sessions', desc: ka ? 'ჩაწერე 10 აჯიმანიების ვარჯიში' : 'Log 10 push-up sessions', max: 10, current: Math.min(workouts, 10), unlocked: workouts >= 10, xp: 50 }
    );
    const legend = list.find(item => item.id === 'legend');
    if (legend) {
      const other = list.filter(item => item.id !== 'legend');
      legend.max = other.length;
      legend.current = other.filter(item => item.unlocked).length;
      legend.unlocked = other.every(item => item.unlocked);
    }
    return list;
  };

  checkAchievements = function () {
    let reward = 0;
    getAchievements().forEach(achievement => {
      if (achievement.unlocked && !S.unlockedAchievements.has(achievement.id)) {
        S.unlockedAchievements.add(achievement.id);
        reward += Number(achievement.xp) || 0;
        showToast(`${t('toast_achievement')}: ${achievement.name} (+${achievement.xp} XP)`, achievement.icon);
      }
    });
    if (reward) S.user.xp = Math.max(0, (Number(S.user.xp) || 0) + reward);
    saveUserToFirebase();
  };

  // Daily quest changes use the same existing path but queue safely while offline.
  updateQuests = function () {
    const today = todayStr();
    if (!S.quests.length || S.quests[0].date !== today) {
      S.quests = generateDailyQuests();
      writeFlexUpValue('users/' + S.uid + '/quests', 'set', S.quests);
    }
  };

  checkQuestCompletion = function () {
    const today = todayStr();
    if (!S.quests.length || S.quests[0].date !== today) return;
    const quests = S.quests[0].quests || [];
    let changed = false;
    quests.forEach(quest => {
      if (quest.completed) return;
      let progress = 0;
      const entry = S.logs[today];
      if (quest.id === 'sets5') progress = entry && entry.type === 'workout' ? (entry.sets || []).length : 0;
      else if (quest.id === 'rep100') progress = entry && entry.type === 'workout' ? Number(entry.total) || 0 : 0;
      else if (quest.id === 'early') progress = entry && entry.type === 'workout' && entry.timestamp && new Date(entry.timestamp).getHours() < 10 ? 1 : 0;
      else if (quest.id === 'streak3') progress = Math.min(streak(), quest.goal);
      else if (quest.id === 'rest') progress = entry && entry.type === 'rest' ? 1 : 0;
      quest.progress = progress;
      if (progress >= quest.goal) {
        quest.completed = true;
        addXP(quest.reward);
        showToast(`${t('toast_quest')}: ${quest.desc} (+${quest.reward} XP)`, '✅');
        changed = true;
      }
    });
    if (changed) writeFlexUpValue('users/' + S.uid + '/quests', 'set', S.quests);
    cacheSnapshot();
  };

  // Router extension for the new training-plan page.
  const baseRender = render;
  render = function (page) {
    if (page === 'plan') renderPlan();
    else baseRender(page);
  };

  function renderPlan() {
    const plan = getPlan();
    const days = LANGSEL === 'ka' ? ['კვი', 'ორშ', 'სამ', 'ოთხ', 'ხუთ', 'პარ', 'შაბ'] : ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    const scheduled = plan.days.length ? plan.days.map(d => days[d]).join(' · ') : (LANGSEL === 'ka' ? 'გეგმა ჯერ არ გაქვს' : 'No training days selected');
    const today = new Date().getDay();
    const todayPlanned = plan.days.includes(today);
    const todayEntry = S.logs[todayStr()];
    const todayStatus = todayEntry && todayEntry.type === 'workout'
      ? (LANGSEL === 'ka' ? 'დღევანდელი ვარჯიში ჩაწერილია' : 'Today’s session is logged')
      : todayPlanned ? (LANGSEL === 'ka' ? 'დღეს გეგმით ვარჯიში გაქვს' : 'Today is a planned training day')
      : (LANGSEL === 'ka' ? 'დღეს დასვენების დღეა' : 'Today is a planned rest day');

    document.getElementById('page-plan').innerHTML = `
      <div class="sh">${LANGSEL === 'ka' ? 'სავარჯიშო გეგმა' : 'Training Plan'}</div>
      <div class="ss">${LANGSEL === 'ka' ? 'შეადგინე რეალისტური კვირის რუტინა დასვენების დღეებით.' : 'Build a realistic weekly routine with recovery days.'}</div>
      <div class="fu-card fu-plan-hero">
        <div class="fu-eyebrow">${LANGSEL === 'ka' ? 'დღევანდელი გეგმა' : 'TODAY’S PLAN'}</div>
        <div class="fu-plan-status">${todayPlanned ? '💪' : '🌙'} ${todayStatus}</div>
        <div class="fu-muted">${scheduled}</div>
        <button class="btn btn-gold" onclick="openLog(todayStr())">${LANGSEL === 'ka' ? 'ვარჯიშის ჩაწერა' : 'Log Push-Up Session'}</button>
      </div>
      <div class="fu-card">
        <div class="fu-card-title">${LANGSEL === 'ka' ? 'კვირის განრიგი' : 'WEEKLY SCHEDULE'}</div>
        <div class="fu-days-grid">
          ${days.map((day, i) => `<label class="fu-day-option"><input type="checkbox" class="fu-plan-day" value="${i}" ${plan.days.includes(i) ? 'checked' : ''}><span>${day}</span></label>`).join('')}
        </div>
        <div class="fu-form-grid">
          <label>${LANGSEL === 'ka' ? 'სეტები' : 'Sets'}<input class="fi" id="fu-plan-sets" type="number" min="1" max="10" value="${plan.sets}"></label>
          <label>${LANGSEL === 'ka' ? 'გამეორება თითო სეტში' : 'Reps per set'}<input class="fi" id="fu-plan-reps" type="number" min="1" max="100" value="${plan.repsPerSet}"></label>
          <label>${LANGSEL === 'ka' ? 'დღიური მიზანი' : 'Daily target'}<input class="fi" id="fu-plan-target" type="number" min="1" max="1000" value="${plan.dailyTarget}"></label>
        </div>
        <p class="fu-muted">${LANGSEL === 'ka' ? 'ეს არის პირადი საორიენტაციო გეგმა და არა სავალდებულო დატვირთვა. შეცვალე ისე, რომ დასვენებაც გქონდეს.' : 'This is a flexible guide, not a required workload. Adjust it to your ability and keep recovery days.'}</p>
        <button class="btn btn-gold" onclick="saveTrainingPlan()">${LANGSEL === 'ka' ? 'გეგმის შენახვა' : 'Save Plan'}</button>
      </div>
      <div class="fu-card">
        <div class="fu-card-title">${LANGSEL === 'ka' ? 'შეტყობინების შეხსენება' : 'WORKOUT REMINDER'}</div>
        <div class="fu-reminder-row">
          <label class="fu-toggle"><input type="checkbox" id="fu-reminder-enabled" ${(S.user.notificationSettings || {}).enabled ? 'checked' : ''}><span></span></label>
          <input class="fi fu-time" id="fu-reminder-time" type="time" value="${escapeHtml((S.user.notificationSettings || {}).time || '18:00')}">
        </div>
        <p class="fu-muted">${LANGSEL === 'ka' ? 'შეხსენება მუშაობს მაშინ, როცა FlexUp ღიაა. ფონურ push-შეტყობინებებს ცალკე სერვერული კონფიგურაცია სჭირდება.' : 'Reminder checks run while FlexUp is open. Background push notifications require separate server-side setup.'}</p>
        <button class="btn btn-dark" onclick="saveReminderSettings()">${LANGSEL === 'ka' ? 'შეხსენების შენახვა' : 'Save Reminder'}</button>
      </div>
      <div class="fu-card">
        <div class="fu-card-title">${LANGSEL === 'ka' ? 'კვირის პროგრესი' : 'WEEKLY PROGRESS'}</div>
        <div class="fu-progress-row"><strong>${weekPushUpTotal().toLocaleString()}</strong><span>${LANGSEL === 'ka' ? 'აჯიმანია ბოლო 7 დღეში' : 'push-ups in the last 7 days'}</span></div>
        <div class="fu-progress-track"><span style="width:${Math.min(100, Math.round(weekPushUpTotal() / Math.max(plan.dailyTarget * Math.max(1, plan.days.length), 1) * 100))}%"></span></div>
      </div>
    `;
  }

  function saveTrainingPlan() {
    const days = Array.from(document.querySelectorAll('.fu-plan-day:checked')).map(input => Number(input.value));
    const sets = Math.min(10, Math.max(1, parseInt(document.getElementById('fu-plan-sets').value, 10) || 3));
    const repsPerSet = Math.min(100, Math.max(1, parseInt(document.getElementById('fu-plan-reps').value, 10) || 10));
    const dailyTarget = Math.min(1000, Math.max(1, parseInt(document.getElementById('fu-plan-target').value, 10) || Number(S.user.target) || 30));
    S.user.trainingPlan = { days, sets, repsPerSet, dailyTarget, updatedAt: Date.now() };
    S.trainingPlan = S.user.trainingPlan;
    S.user.target = dailyTarget;
    saveUserToFirebase();
    showToast(LANGSEL === 'ka' ? 'გეგმა შენახულია' : 'Training plan saved', '📅');
    renderPlan();
  }

  async function saveReminderSettings() {
    const enabled = document.getElementById('fu-reminder-enabled').checked;
    const time = document.getElementById('fu-reminder-time').value || '18:00';
    if (enabled) {
      if (!('Notification' in window)) {
        alert(LANGSEL === 'ka' ? 'ეს ბრაუზერი შეტყობინებებს არ უჭერს მხარს.' : 'This browser does not support notifications.');
        return;
      }
      let permission = Notification.permission;
      if (permission !== 'granted') permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        alert(LANGSEL === 'ka' ? 'შეტყობინებებისთვის ნებართვა საჭიროა.' : 'Notification permission is required.');
        return;
      }
    }
    S.user.notificationSettings = { enabled, time };
    saveUserToFirebase();
    startReminderChecks();
    showToast(LANGSEL === 'ka' ? 'შეხსენება განახლდა' : 'Reminder settings saved', '🔔');
    renderPlan();
  }

  async function sendReminderNotification() {
    const title = 'FlexUp';
    const body = LANGSEL === 'ka' ? 'დღევანდელი აჯიმანიების ჩანაწერი ჯერ არ გაქვს.' : 'You haven’t logged today’s push-up session yet.';
    try {
      if (navigator.serviceWorker && navigator.serviceWorker.ready) {
        const registration = await navigator.serviceWorker.ready;
        if (registration && registration.showNotification) {
          await registration.showNotification(title, { body, icon: 'icon-512.png', badge: 'icon-512.png', tag: 'flexup-daily-reminder' });
          return;
        }
      }
      new Notification(title, { body, icon: 'icon-512.png' });
    } catch (error) {
      console.warn('FlexUp reminder could not be shown:', error);
    }
  }

  function checkReminder() {
    if (!S.uid || !S.user) return;
    const settings = S.user.notificationSettings || {};
    if (!settings.enabled || !('Notification' in window) || Notification.permission !== 'granted') return;
    const now = new Date();
    const current = String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');
    const key = 'flexup_reminder_last_' + S.uid;
    if (current === settings.time && getPlan().days.includes(now.getDay()) && !S.logs[todayStr()] && localStorage.getItem(key) !== todayStr()) {
      localStorage.setItem(key, todayStr());
      sendReminderNotification();
    }
  }

  function startReminderChecks() {
    if (reminderTimer) clearInterval(reminderTimer);
    reminderTimer = setInterval(checkReminder, 30000);
    checkReminder();
  }

  // Home dashboard: preserve the old challenge ring and add current level, current plan and typed push-up metrics.
  const baseRenderHome = renderHome;
  renderHome = function () {
    baseRenderHome();
    const page = document.getElementById('page-home');
    if (!page) return;
    const info = levelInfo(S.user && S.user.xp);
    const legacy = legacyTotal();
    const block = document.createElement('section');
    block.className = 'fu-card fu-level-card';
    block.innerHTML = `
      <div class="fu-level-head"><div><div class="fu-eyebrow">FLEXUP LEVEL</div><div class="fu-level-number">LEVEL ${info.level}</div></div><div class="fu-level-xp">${Number(S.user.xp || 0).toLocaleString()} XP</div></div>
      <div class="fu-progress-track"><span style="width:${info.progress}%"></span></div>
      <div class="fu-level-foot"><span>${info.current} / ${info.needed} XP</span><span>${info.nextAt} XP to level ${info.level + 1}</span></div>
      <div class="fu-mini-stats"><div><b>${pushUpTotal().toLocaleString()}</b><small>${LANGSEL === 'ka' ? 'ახალი აჯიმანიები' : 'Tracked push-ups'}</small></div><div><b>${bestPushUpSet()}</b><small>${LANGSEL === 'ka' ? 'საუკეთესო სეტი' : 'Best set'}</small></div><div><b>${weekPushUpTotal().toLocaleString()}</b><small>${LANGSEL === 'ka' ? 'ბოლო 7 დღე' : 'Last 7 days'}</small></div></div>
      ${legacy ? `<p class="fu-muted fu-legacy-note">${LANGSEL === 'ka' ? `ძველი ჩანაწერებიდან ${legacy.toLocaleString()} გამეორება შენარჩუნებულია საერთო ისტორიაში; ისინი ახალ აჯიმანიების სტატისტიკაში არ გადანაწილებულა.` : `${legacy.toLocaleString()} legacy reps are preserved in your history and are not reclassified as new push-up sessions.`}</p>` : ''}
      <div id="flexup-sync-indicator" class="fu-sync"></div>
      <button class="btn btn-dark fu-plan-shortcut" onclick="go('plan')">📅 ${LANGSEL === 'ka' ? 'სავარჯიშო გეგმა და შეხსენება' : 'Training Plan & Reminder'}</button>
    `;
    const statRow = page.querySelector('.stat-row');
    if (statRow) statRow.after(block); else page.appendChild(block);
    updateSyncIndicator();
  };

  // Stats dashboard extensions and personal bests.
  const baseRenderStats = renderStats;
  renderStats = function () {
    baseRenderStats();
    const page = document.getElementById('page-stats');
    if (!page) return;
    const recent = Array.from({ length: 7 }, (_, index) => {
      const date = new Date();
      date.setDate(date.getDate() - (6 - index));
      const entry = S.logs[fmt(date)];
      return { label: (LANGSEL === 'ka' ? DAYS_KA : DAYS_EN)[date.getDay()], reps: isPushUpEntry(entry) ? Number(entry.total) || 0 : 0 };
    });
    const max = Math.max(1, ...recent.map(day => day.reps));
    const bars = recent.map(day => `<div class="fu-bar-col"><b>${day.reps || ''}</b><span style="height:${Math.max(4, day.reps / max * 82)}px"></span><small>${day.label}</small></div>`).join('');
    const info = levelInfo(S.user && S.user.xp);
    const block = document.createElement('section');
    block.className = 'fu-card fu-analytics';
    block.innerHTML = `
      <div class="fu-card-title">${LANGSEL === 'ka' ? 'აჯიმანიების ანალიტიკა' : 'PUSH-UP ANALYTICS'}</div>
      <div class="fu-stat-grid"><div><strong>${pushUpTotal().toLocaleString()}</strong><span>${LANGSEL === 'ka' ? 'ჩაწერილი აჯიმანიები' : 'Tracked push-ups'}</span></div><div><strong>${bestPushUpSet()}</strong><span>${LANGSEL === 'ka' ? 'საუკეთესო სეტი' : 'Best single set'}</span></div><div><strong>${pushUpLogs().length}</strong><span>${LANGSEL === 'ka' ? 'ვარჯიშის სესიები' : 'Push-up sessions'}</span></div><div><strong>${weekPushUpTotal().toLocaleString()}</strong><span>${LANGSEL === 'ka' ? 'ბოლო 7 დღე' : 'Last 7 days'}</span></div></div>
      <div class="fu-chart-title">${LANGSEL === 'ka' ? 'ბოლო 7 დღის მოცულობა' : 'LAST 7 DAYS · PUSH-UP VOLUME'}</div>
      <div class="fu-bars">${bars}</div>
      <div class="fu-level-inline"><span>LEVEL ${info.level}</span><span>${info.progress}%</span></div>
      <div class="fu-progress-track"><span style="width:${info.progress}%"></span></div>
      <p class="fu-muted">${LANGSEL === 'ka' ? `${legacyWorkoutCount()} ძველი ვარჯიში აღდგენილია საერთო აჯიმანიების სტატისტიკაში. ჩანაწერები Firebase-ში უცვლელად რჩება.` : `${legacyWorkoutCount()} historical workouts are included in Push-Up totals. Original Firebase records remain unchanged.`}</p>
    `;
    page.appendChild(block);
  };

  // Add the plan, reminders and an offline/sync note to the More page.
  const baseRenderMenu = renderMenu;
  renderMenu = function () {
    baseRenderMenu();
    const page = document.getElementById('page-menu');
    if (!page) return;
    const insertion = `
      <div class="menu-section-label">${LANGSEL === 'ka' ? 'ვარჯიში' : 'TRAINING'}</div>
      <div class="menu-inv-btn" onclick="go('plan')"><div class="menu-inv-icon">📅</div><div class="menu-inv-label">${LANGSEL === 'ka' ? 'სავარჯიშო გეგმა და შეხსენებები' : 'Training Plan & Reminders'}</div><div class="menu-inv-arrow">›</div></div>
    `;
    page.innerHTML = page.innerHTML.replace('<div style="margin-top:20px">', insertion + '<div style="margin-top:20px">');
  };

  // Friends leaderboard is intentionally scoped to the user's saved friends; no public directory is exposed.
  const baseRenderFriends = renderFriends;
  renderFriends = function () {
    baseRenderFriends();
    const page = document.getElementById('page-friends');
    if (!page) return;
    let board = document.getElementById('fu-leaderboard');
    if (!board) {
      board = document.createElement('section');
      board.id = 'fu-leaderboard';
      board.className = 'fu-card';
      board.innerHTML = `<div class="fu-card-title">${LANGSEL === 'ka' ? 'მეგობრების რეიტინგი' : 'FRIENDS LEADERBOARD'}</div><div class="fu-muted">${LANGSEL === 'ka' ? 'იტვირთება...' : 'Loading leaderboard...'}</div>`;
      page.appendChild(board);
    }
    const entries = [{ uid: S.uid, name: S.user.name || 'You', xp: Number(S.user.xp) || 0, reps: totalReps(), mine: true }];
    Promise.all(Object.keys(S.friends || {}).map(uid => db.ref('users/' + uid).once('value').then(snap => {
      const user = snap.val();
      if (!user) return null;
      const reps = Object.values(user.logs || {}).reduce((sum, log) => sum + (log && log.type === 'workout' ? Number(log.total) || 0 : 0), 0);
      return { uid, name: user.name || 'Unknown', xp: Number(user.xp) || 0, reps, mine: false };
    }).catch(() => null))).then(rows => {
      const sorted = entries.concat(rows.filter(Boolean)).sort((a, b) => b.xp - a.xp || b.reps - a.reps);
      const medals = ['🥇', '🥈', '🥉'];
      board.innerHTML = `<div class="fu-card-title">${LANGSEL === 'ka' ? 'მეგობრების რეიტინგი' : 'FRIENDS LEADERBOARD'}</div>` + (sorted.length === 1
        ? `<p class="fu-muted">${LANGSEL === 'ka' ? 'დაამატე მეგობრები, რომ რეიტინგი შეივსოს.' : 'Add friends to build your leaderboard.'}</p>`
        : sorted.map((row, i) => `<div class="fu-rank-row ${row.mine ? 'is-me' : ''}"><span class="fu-rank-pos">${medals[i] || '#' + (i + 1)}</span><span class="fu-rank-name">${escapeHtml(row.name)} ${row.mine ? (LANGSEL === 'ka' ? '(შენ)' : '(you)') : ''}</span><span class="fu-rank-xp">${row.xp.toLocaleString()} XP</span></div>`).join(''));
    });
  };

  const baseRenderProf = renderProf;
  renderProf = function () {
    baseRenderProf();
    const page = document.getElementById('page-prof');
    if (!page || S.editMode) return;
    const badge = page.querySelector('.prof-hero-info .xp-badge');
    if (badge) {
      const info = levelInfo(S.user && S.user.xp);
      const level = document.createElement('div');
      level.className = 'fu-profile-level';
      level.innerHTML = `<strong>LEVEL ${info.level}</strong><span>${info.current}/${info.needed} XP to next level</span>`;
      badge.after(level);
    }
  };

  // Keep XP rewards for old achievements; titles only change their visible copy, not stored IDs.
  const baseGetTitleText = getTitleText;
  getTitleText = function (titleId) {
    if (titleId === 'title-mythic') return LANGSEL === 'ka' ? '⚡ მითიური ელიტა' : '⚡ Mythic Elite';
    return baseGetTitleText(titleId);
  };

  /* ═══════════════════════════════════════════════════════════════
     FLEXUP 3.2 — APP REBUILD + SAFE GOAL RESET
     Visual layer and challenge-cycle logic; existing Firebase paths,
     authentication, workout records, achievements and social data stay.
     ═══════════════════════════════════════════════════════════════ */

  function cycleStartDate() {
    return (S.user && (S.user.goalStartDate || S.user.startDate)) || todayStr();
  }

  function cycleStartTime() {
    const explicit = Number(S.user && S.user.goalStartedAt);
    if (explicit > 0) return explicit;
    const date = cycleStartDate();
    const parsed = new Date(date + 'T00:00:00');
    return Number.isNaN(parsed.getTime()) ? 0 : parsed.getTime();
  }

  function goalWorkoutDays() {
    const startDate = cycleStartDate();
    const startTime = cycleStartTime();
    return pushUpLogs().filter(([date, entry]) => {
      if (date < startDate) return false;
      if (Number(entry.timestamp) > 0) return Number(entry.timestamp) >= startTime;
      // Older entries without timestamps are only counted when they are on a later day.
      return date > startDate;
    });
  }

  function goalCompletionPercent() {
    const targetDays = Math.max(1, Number(S.user && S.user.goalDays) || 30);
    return Math.min(100, Math.round(goalWorkoutDays().length / targetDays * 100));
  }

  pct = function () { return goalCompletionPercent(); };
  dLeft = function () { return Math.max(0, (Number(S.user && S.user.goalDays) || 30) - goalWorkoutDays().length); };

  function openGoalReset() {
    if (!S.user) return;
    const ka = LANGSEL === 'ka';
    const body = document.getElementById('modal-body');
    if (!body) return;
    body.innerHTML = `
      <div class="nx-reset-modal">
        <div class="nx-modal-kicker">${ka ? 'ახალი დასაწყისი' : 'FRESH START'}</div>
        <h2>${ka ? 'მიზნის განულება' : 'Reset your goal'}</h2>
        <p>${ka ? 'დაიწყე ახალი გამოწვევა. ძველი ვარჯიშები, რეკორდები, XP და ისტორია უცვლელად დარჩება.' : 'Start a new challenge. Your workout history, personal records, XP and account will stay untouched.'}</p>
        <div class="nx-reset-fields">
          <label>${ka ? 'გამოწვევის ხანგრძლივობა (დღე)' : 'Challenge duration (days)'}
            <input class="fi" id="nx-goal-days" type="number" min="7" max="365" value="${Math.min(365, Math.max(7, Number(S.user.goalDays) || 30))}">
          </label>
          <label>${ka ? 'დღიური სამიზნე (აჯიმანია)' : 'Daily push-up target'}
            <input class="fi" id="nx-goal-target" type="number" min="1" max="1000" value="${Math.min(1000, Math.max(1, Number(S.user.target) || 30))}">
          </label>
        </div>
        <div class="nx-reset-note"><span>↻</span><div>${ka ? 'მხოლოდ გამოწვევის პროგრესი დაიწყება თავიდან. ძველი ჩანაწერები არ იშლება.' : 'Only the challenge counter restarts. Past records are never deleted.'}</div></div>
        <button class="btn btn-gold nx-reset-confirm" onclick="confirmGoalReset()">${ka ? 'ახალი მიზნის დაწყება' : 'Start new goal'}</button>
        <button class="btn btn-dark" onclick="hideModal()">${ka ? 'გაუქმება' : 'Cancel'}</button>
      </div>`;
    showModal();
  }

  function confirmGoalReset() {
    if (!S.user) return;
    const daysInput = document.getElementById('nx-goal-days');
    const targetInput = document.getElementById('nx-goal-target');
    const days = Number(daysInput && daysInput.value);
    const target = Number(targetInput && targetInput.value);
    if (!Number.isInteger(days) || days < 7 || days > 365) {
      alert(LANGSEL === 'ka' ? 'ხანგრძლივობა უნდა იყოს 7-დან 365 დღემდე.' : 'Duration must be between 7 and 365 days.');
      return;
    }
    if (!Number.isInteger(target) || target < 1 || target > 1000) {
      alert(LANGSEL === 'ka' ? 'დღიური მიზანი უნდა იყოს 1-დან 1000-მდე.' : 'Daily target must be between 1 and 1,000.');
      return;
    }
    const now = Date.now();
    S.user.goalDays = days;
    S.user.target = target;
    S.user.goalStartDate = todayStr();
    S.user.goalStartedAt = now;
    if (S.user.trainingPlan && typeof S.user.trainingPlan === 'object') {
      S.user.trainingPlan.dailyTarget = target;
      S.trainingPlan = S.user.trainingPlan;
    }
    saveUserToFirebase();
    hideModal();
    render(S.curPage || 'home');
    showToast(LANGSEL === 'ka' ? 'ახალი მიზანი დაიწყო — ისტორია შენარჩუნებულია' : 'New goal started — history preserved', '🎯');
  }

  function nxAvatar() {
    const user = S.user || {};
    if (user.avatarImg) return `<img src="${user.avatarImg}" alt="" class="nx-avatar-img">`;
    return `<span>${escapeHtml(user.avatar || '👤')}</span>`;
  }

  function nxDateLabel(date) {
    return new Date(date + 'T12:00:00').toLocaleDateString(LANGSEL === 'ka' ? 'ka-GE' : 'en-US', { month: 'short', day: 'numeric' });
  }

  // Rebuilt Home screen: a new visual hierarchy, daily action, goal ring and recent activity.
  renderHome = function () {
    const page = document.getElementById('page-home');
    if (!page || !S.user) return;
    const ka = LANGSEL === 'ka';
    const user = S.user;
    const now = new Date();
    const greeting = now.getHours() < 12 ? (ka ? 'დილა მშვიდობისა' : 'GOOD MORNING') : now.getHours() < 18 ? (ka ? 'კარგი დღე' : 'GOOD AFTERNOON') : (ka ? 'საღამო მშვიდობისა' : 'GOOD EVENING');
    const today = todayStr();
    const todayLog = S.logs[today];
    const todayReps = isPushUpEntry(todayLog) ? Number(todayLog.total) || 0 : 0;
    const target = Math.max(1, Number(user.target) || 30);
    const targetPct = Math.min(100, Math.round(todayReps / target * 100));
    const goalDays = Math.max(1, Number(user.goalDays) || 30);
    const completedDays = goalWorkoutDays().length;
    const goalPct = goalCompletionPercent();
    const info = levelInfo(user.xp || 0);
    const circumference = 2 * Math.PI * 48;
    const offset = circumference * (1 - goalPct / 100);
    const week = Array.from({ length: 7 }, (_, index) => {
      const date = new Date(); date.setDate(date.getDate() - (6 - index));
      const key = fmt(date); const entry = S.logs[key];
      return { key, day: (ka ? DAYS_KA : DAYS_EN)[date.getDay()], reps: isPushUpEntry(entry) ? Number(entry.total) || 0 : 0 };
    });
    const maxWeek = Math.max(1, ...week.map(item => item.reps));
    const weeklyBars = week.map(item => `<div class="nx-week-col"><b>${item.reps || ''}</b><span style="height:${Math.max(4, item.reps / maxWeek * 62)}px"></span><small>${item.day}</small></div>`).join('');
    const recent = pushUpLogs().sort((a,b) => b[0].localeCompare(a[0])).slice(0,3);
    const recentHtml = recent.length ? recent.map(([date, entry]) => `<div class="nx-activity-row"><div class="nx-activity-icon">✦</div><div class="nx-activity-copy"><strong>${ka ? 'აჯიმანიების ვარჯიში' : 'Push-up session'}</strong><small>${nxDateLabel(date)} · ${(entry.sets || []).length} ${ka ? 'სეტი' : 'sets'}</small></div><b>${Number(entry.total || 0).toLocaleString()} <small>${ka ? 'გამ.' : 'reps'}</small></b></div>`).join('') : `<div class="nx-empty">${ka ? 'ჯერ ვარჯიში არ დაგიფიქსირებია. დაიწყე პირველი სესია!' : 'No sessions yet. Start your first workout!'}</div>`;
    const todayStatus = todayLog && todayLog.type === 'rest'
      ? (ka ? 'დღეს დასვენების დღე გაქვს' : 'Rest day today')
      : todayReps >= target ? (ka ? 'დღიური მიზანი შესრულებულია!' : 'Daily target completed!')
      : todayReps > 0 ? (ka ? 'კარგი დასაწყისია — გააგრძელე' : 'Good start — keep going')
      : (ka ? 'დღევანდელი სესია ჯერ არ დაგიწყია' : 'You have not started today’s session');

    page.innerHTML = `
      <div class="nx-home">
        <header class="nx-topbar">
          <div class="nx-brand"><div class="nx-brand-mark">F</div><div><strong>FLEXUP</strong><small>${ka ? 'შენი პროგრესის სივრცე' : 'YOUR TRAINING SPACE'}</small></div></div>
          <button class="nx-profile-chip" onclick="go('prof')" aria-label="Profile">${nxAvatar()}</button>
        </header>
        <section class="nx-welcome"><div><div class="nx-kicker">${greeting}</div><h1>${ka ? 'მზად ხარ,' : 'READY, ' }<span>${escapeHtml(user.name || (ka ? 'მეგობარო' : 'ATHLETE'))}?</span></h1><p>${ka ? 'ერთი ვარჯიში კიდევ ერთი ნაბიჯია წინ.' : 'One session at a time. Keep moving forward.'}</p></div><div class="nx-streak"><span>✦</span><strong>${streak()}</strong><small>${ka ? 'დღიანი სერია' : 'DAY STREAK'}</small></div></section>
        <section class="nx-goal-hero">
          <div class="nx-goal-glow"></div>
          <div class="nx-goal-head"><div><span class="nx-kicker">${ka ? 'მიმდინარე გამოწვევა' : 'CURRENT CHALLENGE'}</span><h2>${goalDays} ${ka ? 'დღიანი მიზანი' : 'DAY CHALLENGE'}</h2></div><span class="nx-active-pill"><i></i>${ka ? 'აქტიური' : 'ACTIVE'}</span></div>
          <div class="nx-goal-content">
            <div class="nx-goal-ring"><svg viewBox="0 0 116 116" role="img" aria-label="${goalPct}%"><circle class="nx-ring-bg" cx="58" cy="58" r="48"></circle><circle class="nx-ring-value" cx="58" cy="58" r="48" stroke-dasharray="${circumference}" stroke-dashoffset="${offset}"></circle></svg><div><strong>${goalPct}%</strong><small>${ka ? 'შესრულება' : 'COMPLETE'}</small></div></div>
            <div class="nx-goal-numbers"><div><strong>${completedDays}<span>/${goalDays}</span></strong><small>${ka ? 'ვარჯიშის დღე' : 'WORKOUT DAYS'}</small></div><div><strong>${Math.max(0, goalDays - completedDays)}</strong><small>${ka ? 'დარჩენილი დღე' : 'DAYS LEFT'}</small></div><button class="nx-text-button" onclick="openGoalReset()">↻ ${ka ? 'მიზნის განულება' : 'Reset goal'}</button></div>
          </div>
          <div class="nx-goal-foot"><span>${ka ? 'დაწყება' : 'STARTED'} · ${nxDateLabel(cycleStartDate())}</span><span>${info.level} ${ka ? 'დონე' : 'LEVEL'} · ${Number(user.xp || 0).toLocaleString()} XP</span></div>
        </section>
        <section class="nx-daily-card">
          <div class="nx-section-head"><div><span class="nx-kicker">${ka ? 'დღევანდელი ვარჯიში' : 'TODAY’S WORKOUT'}</span><h2>${ka ? 'აჯიმანიების სესია' : 'Push-up session'}</h2></div><span class="nx-today-dot ${todayReps >= target ? 'is-done' : ''}">${todayReps >= target ? '✓' : '●'}</span></div>
          <div class="nx-daily-count"><strong>${todayReps.toLocaleString()}</strong><span>/ ${target.toLocaleString()} <small>${ka ? 'გამეორება' : 'REPS'}</small></span></div>
          <div class="nx-track"><span style="width:${targetPct}%"></span></div>
          <div class="nx-daily-foot"><span>${todayStatus}</span><b>${targetPct}%</b></div>
          <div class="nx-daily-actions"><button class="nx-primary-action" onclick="openLog('${today}')"><span>＋</span>${todayReps ? (ka ? 'სესიის განახლება' : 'Update session') : (ka ? 'ვარჯიშის დაწყება' : 'Start workout')}</button>${(!todayLog || todayLog.type !== 'rest') ? `<button class="nx-secondary-action" onclick="saveRest('${today}')">${ka ? 'დასვენება' : 'Rest day'}</button>` : `<button class="nx-secondary-action" onclick="openLog('${today}')">${ka ? 'ჩანაწერის ნახვა' : 'View log'}</button>`}</div>
        </section>
        <section class="nx-quick-stats"><div><small>${ka ? 'სულ აჯიმანია' : 'TOTAL PUSH-UPS'}</small><strong>${pushUpTotal().toLocaleString()}</strong><span>↗</span></div><div><small>${ka ? 'საუკეთესო სეტი' : 'BEST SET'}</small><strong>${bestPushUpSet().toLocaleString()}</strong><span>✦</span></div><div><small>${ka ? 'ბოლო 7 დღე' : 'LAST 7 DAYS'}</small><strong>${weekPushUpTotal().toLocaleString()}</strong><span>◷</span></div></section>
        <section class="nx-panel"><div class="nx-panel-head"><div><span class="nx-kicker">${ka ? 'აქტივობა' : 'ACTIVITY'}</span><h3>${ka ? 'ბოლო 7 დღე' : 'Last 7 days'}</h3></div><button class="nx-link-button" onclick="go('stats')">${ka ? 'ყველა' : 'View all'} →</button></div><div class="nx-week-chart">${weeklyBars}</div></section>
        <section class="nx-panel"><div class="nx-panel-head"><div><span class="nx-kicker">${ka ? 'ისტორია' : 'HISTORY'}</span><h3>${ka ? 'ბოლო სესიები' : 'Recent sessions'}</h3></div><button class="nx-link-button" onclick="go('cal')">${ka ? 'კალენდარი' : 'Calendar'} →</button></div><div class="nx-activity-list">${recentHtml}</div></section>
        <section class="nx-bottom-shortcuts"><button onclick="go('plan')"><span>▦</span><b>${ka ? 'გეგმა' : 'Training plan'}</b><small>${ka ? 'კვირის განრიგი' : 'Weekly schedule'}</small></button><button onclick="go('stats')"><span>⌁</span><b>${ka ? 'ანალიტიკა' : 'Analytics'}</b><small>${ka ? 'შენი შედეგები' : 'Your progress'}</small></button><button onclick="go('friends')"><span>♧</span><b>${ka ? 'მეგობრები' : 'Friends'}</b><small>${ka ? 'ერთად წინ' : 'Grow together'}</small></button></section>
        <div id="flexup-sync-indicator" class="fu-sync"></div>
      </div>`;
    updateSyncIndicator();
  };

  // Rebuilt analytics page with challenge-cycle-aware progress.
  renderStats = function () {
    const page = document.getElementById('page-stats');
    if (!page || !S.user) return;
    const ka = LANGSEL === 'ka';
    const logs = pushUpLogs();
    const total = pushUpTotal();
    const days = goalWorkoutDays().length;
    const goal = Math.max(1, Number(S.user.goalDays) || 30);
    const best = bestPushUpSet();
    const avg = logs.length ? Math.round(total / logs.length) : 0;
    const recent = Array.from({ length: 7 }, (_, i) => {
      const date = new Date(); date.setDate(date.getDate() - (6 - i));
      const key = fmt(date); const entry = S.logs[key];
      return { label: (ka ? DAYS_KA : DAYS_EN)[date.getDay()], reps: isPushUpEntry(entry) ? Number(entry.total) || 0 : 0 };
    });
    const max = Math.max(1, ...recent.map(x => x.reps));
    const bars = recent.map(x => `<div class="nx-week-col"><b>${x.reps || ''}</b><span style="height:${Math.max(4, x.reps / max * 76)}px"></span><small>${x.label}</small></div>`).join('');
    const achievements = getAchievements().slice(0, 8).map(a => `<div class="nx-achievement ${a.unlocked ? 'unlocked' : ''}"><span>${a.icon}</span><div><strong>${escapeHtml(a.name)}</strong><small>${escapeHtml(a.desc)}</small><div class="nx-ach-track"><i style="width:${a.max ? Math.min(100, Math.round(a.current / a.max * 100)) : (a.unlocked ? 100 : 0)}%"></i></div></div><b>${a.unlocked ? '✓' : (a.max ? `${a.current}/${a.max}` : '🔒')}</b></div>`).join('');
    const quests = S.quests.length && S.quests[0].date === todayStr() ? S.quests[0].quests || [] : [];
    page.innerHTML = `<div class="nx-page nx-stats-page">
      <div class="nx-page-heading"><span class="nx-kicker">${ka ? 'შენი შედეგები' : 'YOUR PERFORMANCE'}</span><h1>${ka ? 'ანალიტიკა' : 'Analytics'}<em>.</em></h1><p>${ka ? 'ყოველი სესია შენს პროგრესს ქმნის.' : 'Every session adds up to progress.'}</p></div>
      <div class="nx-stats-hero"><span class="nx-kicker">${ka ? 'სულ დაფიქსირებული' : 'TOTAL TRACKED'}</span><strong>${total.toLocaleString()}</strong><small>${ka ? 'აჯიმანია' : 'PUSH-UPS'}</small><div class="nx-stats-hero-glow"></div></div>
      <div class="nx-metric-grid"><div><small>${ka ? 'სესიები' : 'SESSIONS'}</small><strong>${logs.length}</strong></div><div><small>${ka ? 'საუკეთესო სეტი' : 'BEST SET'}</small><strong>${best}</strong></div><div><small>${ka ? 'საშუალო სესია' : 'SESSION AVG.'}</small><strong>${avg}</strong></div><div><small>${ka ? 'ამ კვირაში' : 'THIS WEEK'}</small><strong>${weekPushUpTotal()}</strong></div></div>
      <section class="nx-panel"><div class="nx-panel-head"><div><span class="nx-kicker">${ka ? 'თანმიმდევრულობა' : 'CONSISTENCY'}</span><h3>${ka ? 'კვირის აქტივობა' : 'Weekly activity'}</h3></div><span class="nx-active-pill">7 ${ka ? 'დღე' : 'DAYS'}</span></div><div class="nx-week-chart nx-week-chart-large">${bars}</div></section>
      <section class="nx-panel nx-challenge-panel"><div class="nx-panel-head"><div><span class="nx-kicker">${ka ? 'მიმდინარე მიზანი' : 'CURRENT GOAL'}</span><h3>${goal} ${ka ? 'დღე' : 'days'}</h3></div><button class="nx-link-button" onclick="openGoalReset()">↻ ${ka ? 'განულება' : 'Reset'}</button></div><div class="nx-progress-line"><span style="width:${goalCompletionPercent()}%"></span></div><div class="nx-progress-caption"><b>${days} / ${goal}</b><span>${goalCompletionPercent()}% ${ka ? 'შესრულებულია' : 'completed'}</span></div><small>${ka ? 'მიზნის განულება ისტორიას არ შლის.' : 'Resetting the goal never deletes your history.'}</small></section>
      ${quests.length ? `<section class="nx-panel"><div class="nx-panel-head"><div><span class="nx-kicker">${ka ? 'დღიური მისიები' : 'DAILY MISSIONS'}</span><h3>${ka ? 'დღევანდელი მისიები' : 'Today’s missions'}</h3></div></div>${quests.map(q => `<div class="nx-mission-row"><span>${q.completed ? '✓' : '○'}</span><div><strong>${escapeHtml(q.desc)}</strong><small>${q.progress}/${q.goal}</small></div><b>+${q.reward} XP</b></div>`).join('')}</section>` : ''}
      <section class="nx-panel"><div class="nx-panel-head"><div><span class="nx-kicker">${ka ? 'მიღწევები' : 'MILESTONES'}</span><h3>${ka ? 'მიღწევები' : 'Achievements'}</h3></div></div><div class="nx-achievements">${achievements}</div></section>
    </div>`;
  };

  // Add an explicit, safe goal-reset panel to the account page.
  const nxBaseRenderProf = renderProf;
  renderProf = function () {
    nxBaseRenderProf();
    const page = document.getElementById('page-prof');
    if (!page || S.editMode || page.querySelector('.nx-goal-settings')) return;
    const ka = LANGSEL === 'ka';
    const card = document.createElement('section');
    card.className = 'nx-panel nx-goal-settings';
    card.innerHTML = `<div class="nx-panel-head"><div><span class="nx-kicker">${ka ? 'გამოწვევის მართვა' : 'CHALLENGE SETTINGS'}</span><h3>${ka ? 'შენი მიზანი' : 'Your goal'}</h3></div><span class="nx-settings-icon">◎</span></div><p>${ka ? `${S.user.goalDays || 30}-დღიანი გამოწვევა · დღიური სამიზნე ${S.user.target || 30} აჯიმანია` : `${S.user.goalDays || 30}-day challenge · daily target ${S.user.target || 30} push-ups`}</p><button class="nx-secondary-action nx-wide-action" onclick="openGoalReset()">↻ ${ka ? 'მიზნის განულება' : 'Reset goal'}</button><small>${ka ? 'ძველი ვარჯიშები, რეკორდები და XP შენარჩუნდება.' : 'Past workouts, records and XP will be preserved.'}</small>`;
    page.appendChild(card);
  };

  Object.assign(window, { openGoalReset, confirmGoalReset, goalWorkoutDays });

  function installNetworkHandlers() {
    window.addEventListener('online', () => {
      if (!lastNetworkState) showToast(LANGSEL === 'ka' ? 'კავშირი აღდგა' : 'Connection restored', '🌐');
      lastNetworkState = true;
      syncPendingWrites();
      updateSyncIndicator();
    });
    window.addEventListener('offline', () => {
      lastNetworkState = false;
      updateSyncIndicator();
      if (S.user) showToast(LANGSEL === 'ka' ? 'ოფლაინ რეჟიმი' : 'Offline mode', '📡');
    });
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) {
        syncPendingWrites();
        checkReminder();
        updateSyncIndicator();
      }
    });
  }

  // Lightweight offline shell. Firebase requests are never cached by this service worker.
  function registerServiceWorker() {
    if (!('serviceWorker' in navigator) || !/^https?:$/.test(location.protocol)) return;
    navigator.serviceWorker.register('./sw.js').catch(error => console.warn('FlexUp service worker registration failed:', error));
  }

  // Expose inline HTML handlers used by the plan and reminder controls.
  Object.assign(window, {
    writeFlexUpValue,
    renderPlan,
    saveTrainingPlan,
    saveReminderSettings,
    syncPendingWrites,
    pushUpTotal,
    levelInfo
  });

  installNetworkHandlers();
  registerServiceWorker();
  startReminderChecks();
})();

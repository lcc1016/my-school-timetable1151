/** 
 * ============================================================ 
 *  課表查詢系統 - 應用程式邏輯 (app.js) 
 *  民雄國中 
 * ============================================================ 
 */ 

/* ── 全域設定 ─────────────────────────────────────────────── */ 
const GAS_WEB_APP_URL = "https://script.google.com/macros/s/AKfycbyymH4_8hdi1SmccV6-m8hMsVJhkdEHDBtci9kluH_gb-37ERTX-JL4OOE_z7od6fSgUw/exec";

// 巡堂紀錄 Apps Script Web App 網址：部署後將網址貼在下方引號內
const PATROL_LOG_WEB_APP_URL = 'https://script.google.com/macros/s/AKfycbw4yDSIqCicuF_n7jVU2F277Nt9BnLs-ZBLMdS61DRk1BmiY9V3iRs3XMVdJJo7W_U3/exec';

function openPatrolRecordForm(day, period, className, subjectTeacher) {
    if (!patrolAuthenticated || !currentPatrolOfficer) {
        alert('請先登入巡堂人員帳號。');
        return;
    }
    if (!PATROL_LOG_WEB_APP_URL || PATROL_LOG_WEB_APP_URL.includes('請填入')) {
        alert('請先將巡堂紀錄 Apps Script 部署網址填入 app.js 的 PATROL_LOG_WEB_APP_URL。');
        return;
    }

    const params = new URLSearchParams({
        officer: currentPatrolOfficer,
        day: `星期${DAYS[day - 1]}`,
        period: String(period),
        className: className,
        subjectTeacher: subjectTeacher
    });
    window.open(`${PATROL_LOG_WEB_APP_URL}?${params.toString()}`, '_blank', 'noopener');
}

// 開啟巡堂紀錄查詢網頁（沿用同一個 Apps Script Web App）


function openPatrolLogQuery() {
    // 確認巡堂人員已登入
    if (!patrolAuthenticated || !currentPatrolOfficer) {
        alert('請先登入巡堂人員帳號。');
        return;
    }

    if (!PATROL_LOG_WEB_APP_URL ||
        PATROL_LOG_WEB_APP_URL.includes('請填入')) {
        alert('尚未設定巡堂紀錄 Apps Script 部署網址。');
        return;
    }

    // 組合查詢頁網址
    const url = new URL(PATROL_LOG_WEB_APP_URL);

    // 指定開啟查詢頁
    url.searchParams.set('view', 'records');

    // ★ 關鍵修正：傳送目前登入人員身分
    url.searchParams.set('officer', currentPatrolOfficer);

    console.log('目前登入巡堂人員：', currentPatrolOfficer);
    console.log('即將開啟巡堂紀錄查詢：', url.toString());

    window.location.href = url.toString();
}


 

/* ── 全域狀態 ─────────────────────────────────────────────── */ 
let scheduleData          = [];   // 儲存解析後的 CSV 全部課表資料陣列
let homeroomData          = {};   // 儲存各班導師資料的 JSON 物件
let lockedData            = {};   // 儲存 1~7 節課綁課規則資料的 JSON 物件
let lockedDataP8          = {};   // 儲存第 8 節獨立綁課規則資料的 JSON 物件
let isLoggedIn            = false; // 紀錄使用者是否已成功登入系統的布林值
let navHistory            = [];   // 儲存頁面導航歷史紀錄的陣列 [{type, value}]
let classGroups           = {};   // 儲存班級分類（七年級、八年級等）的物件
let subjectTeachers       = {};   // 儲存科目對應教師清單 Mapping 的物件
let currentDisplayedClass = '';   // 紀錄目前畫面上顯示的班級名稱

// 巡堂課表獨立登入狀態
// 代碼不寫在前端：由計數器 Apps Script 查試算表「巡堂代碼」工作表驗證
// （更新代碼優先，未更改者用原代碼；英文字母不分大小寫）
let patrolAuthenticated = false;
let currentPatrolOfficer = '';


const PERIODS_ALL   = [0, 1, 2, 3, 4, 5, 6, 7, 8]; // 定義所有節次陣列 (0=早修, 1~8=第1~8節)
const DAYS          = ['一', '二', '三', '四', '五']; // 定義星期名稱陣列

/* ── DOM 參考 ─────────────────────────────────────────────── */ 
let loginView, queryView, resultView, loadingOverlay, scheduleTitle, scheduleTableContainer; 

function initDomReferences() { 
    loginView = document.getElementById('loginView'); 
    queryView = document.getElementById('queryView'); 
    resultView = document.getElementById('resultView'); 
    loadingOverlay = document.getElementById('loadingOverlay'); 
    scheduleTitle = document.getElementById('scheduleTitle'); 
    scheduleTableContainer = document.getElementById('scheduleTableContainer'); 
} 

/* ═══════════════════════════════════════════════════════════
    瀏覽統計計數器 (串接 Google Apps Script 後端)
═══════════════════════════════════════════════════════════ */ 
async function initViewCounter() { 
    if (!GAS_WEB_APP_URL || GAS_WEB_APP_URL.includes("YOUR_DEPLOYMENT_ID")) return; 

    try { 
        const response = await fetch(`${GAS_WEB_APP_URL}?action=getCounter`); 
        if (!response.ok) throw new Error(`HTTP 錯誤 ${response.status}`); 
        
        const data = await response.json(); 
        console.log("GAS 回傳資料 (init):", data); 

        const monthVal = (data && data.month !== undefined) ? data.month : 0; 
        const totalVal = (data && data.total !== undefined) ? data.total : (data ? (data.count || 0) : 0); 

        updateCounterDisplay(monthVal, totalVal); 
    } catch (err) { 
        console.error('讀取雲端計數器失敗:', err); 
    } 
} 

async function incrementViewCounter() { 
    if (!GAS_WEB_APP_URL || GAS_WEB_APP_URL.includes("YOUR_DEPLOYMENT_ID")) return; 

    try { 
        const response = await fetch(`${GAS_WEB_APP_URL}?action=increment`); 
        if (!response.ok) throw new Error(`HTTP 錯誤 ${response.status}`); 
        
        const data = await response.json(); 
        console.log("GAS 回傳資料 (increment):", data); 

        const monthVal = (data && data.month !== undefined) ? data.month : 0; 
        const totalVal = (data && data.total !== undefined) ? data.total : (data ? (data.count || 0) : 0); 

        updateCounterDisplay(monthVal, totalVal); 
    } catch (err) { 
        console.error('更新雲端計數器失敗:', err); 
    } 
} 

function updateCounterDisplay(monthTotal, overallTotal) { 
    const monthEls = document.querySelectorAll('#monthViews, .month-visitor-count'); 
    monthEls.forEach(el => { 
        if (el) el.textContent = Number(monthTotal || 0).toLocaleString(); 
    }); 

    const totalEls = document.querySelectorAll('#totalViews, #visitorCount, .total-visitor-count'); 
    totalEls.forEach(el => { 
        if (el) el.textContent = Number(overallTotal || 0).toLocaleString(); 
    }); 
} 

/* ═══════════════════════════════════════════════════════════
    視圖切換
═══════════════════════════════════════════════════════════ */ 
function showView(viewId) { 
    [loginView, queryView, resultView].forEach(v => { 
        if (v) { 
            v.classList.remove('active', 'result-active'); 
            v.style.display = 'none'; 
        } 
    }); 
    const target = document.getElementById(viewId); 
    if (!target) return; 
    if (viewId === 'resultView') { 
        target.classList.add('result-active'); 
        target.style.display = 'block'; 
    } else { 
        target.classList.add('active'); 
        target.style.display = 'flex'; 
    } 
    window.scrollTo({ top: 0, behavior: 'smooth' }); 
} 

function showQueryView() { 
    navHistory = []; 
    resetGradeSelects(); 
    showView('queryView'); 
} 

function logout() {
    patrolAuthenticated = false;
    currentPatrolOfficer = '';
    isLoggedIn   = false; 
    scheduleData = []; 
    homeroomData = {}; 
    lockedData   = {}; 
    lockedDataP8 = {}; 
    navHistory   = []; 
    const errEl   = document.getElementById('loginError'); 
    if (errEl) errEl.textContent = ''; 
    showView('loginView'); 
} 

/* ═══════════════════════════════════════════════════════════
    導航歷史（返回上一頁）
═══════════════════════════════════════════════════════════ */ 
function pushNav(type, value) { 
    navHistory.push({ type, value }); 
    updateBackBtn(); 
} 

function goBack() { 
    if (navHistory.length <= 1) { 
        showQueryView(); 
        return; 
    } 
    navHistory.pop(); 
    const prev = navHistory[navHistory.length - 1]; 
    navHistory.pop(); 
    if (prev.type === 'class') displayClassSchedule(prev.value);
    else if (prev.type === 'teacher') displayTeacherSchedule(prev.value);
    else if (prev.type === 'patrol') displayPatrolSchedule(prev.value.day, prev.value.period); 
} 

function updateBackBtn() { 
    const btn = document.getElementById('backBtn'); 
    if (!btn) return; 
    btn.style.visibility = navHistory.length > 1 ? 'visible' : 'hidden'; 
} 

/* ═══════════════════════════════════════════════════════════
    上一班 / 下一班 快速切換邏輯
═══════════════════════════════════════════════════════════ */ 
function getClassNavigationInfo(className) { 
    if (!className) return { list: [], index: -1 }; 
    
    let targetGroup = null; 
    for (const groupName in classGroups) { 
        if (classGroups[groupName].includes(className)) { 
            targetGroup = classGroups[groupName]; 
            break; 
        } 
    } 

    if (!targetGroup) return { list: [], index: -1 }; 

    const index = targetGroup.indexOf(className); 
    return { list: targetGroup, index }; 
} 

function navigateClass(direction) { 
    if (!currentDisplayedClass) return; 

    const { list, index } = getClassNavigationInfo(currentDisplayedClass); 
    if (index === -1) return; 

    const newIndex = index + direction; 
    if (newIndex >= 0 && newIndex < list.length) { 
        const targetClass = list[newIndex]; 
        
        if (navHistory.length > 0) { 
            navHistory[navHistory.length - 1] = { type: 'class', value: targetClass }; 
        } 
        
        displayClassSchedule(targetClass); 
    } 
} 

function updateClassNavButtons(className) { 
    const prevBtn = document.getElementById('prevClassBtn'); 
    const nextBtn = document.getElementById('nextClassBtn'); 
    if (!prevBtn || !nextBtn) return; 

    const { list, index } = getClassNavigationInfo(className); 

    if (index === -1 || list.length <= 1) { 
        prevBtn.style.display = 'none'; 
        nextBtn.style.display = 'none'; 
        return; 
    } 

    prevBtn.style.display = 'inline-block'; 
    nextBtn.style.display = 'inline-block'; 

    prevBtn.disabled = (index === 0); 
    nextBtn.disabled = (index === list.length - 1); 
} 

/* ═══════════════════════════════════════════════════════════
    學期下拉選單初始化
═══════════════════════════════════════════════════════════ */ 
function populateSemesterSelect() { 
    const sel = document.getElementById('semesterSelect'); 
    if (!sel || typeof CONFIG === 'undefined' || !CONFIG.SEMESTERS) return; 
    
    sel.innerHTML = ''; 
    const keys = Object.keys(CONFIG.SEMESTERS); 

    keys.forEach((label, i) => { 
        const opt = document.createElement('option'); 
        opt.value       = label; 
        opt.textContent = label; 
        if (i === keys.length - 1) opt.selected = true; 
        sel.appendChild(opt); 
    }); 
} 

/* ═══════════════════════════════════════════════════════════
    CSV 與 JSON 載入與解析
═══════════════════════════════════════════════════════════ */ 
async function fetchAndParseCSV(semLabel) { 
    if (loadingOverlay) loadingOverlay.classList.add('show'); 

    let csvUrl = './teacher_11501.csv'; 
    let jsonUrl = './homerooms_11501.json'; 
    let lockUrl = './locked_courses_11501.json'; 
    let lockP8Url = './8locked_courses_11501.json'; 

    if (typeof CONFIG !== 'undefined' && CONFIG.SEMESTERS && semLabel && CONFIG.SEMESTERS[semLabel]) { 
        const semObj = CONFIG.SEMESTERS[semLabel]; 
        if (typeof semObj === 'string') { 
            csvUrl = semObj; 
        } else if (typeof semObj === 'object') { 
            csvUrl = semObj.csv || csvUrl; 
            jsonUrl = semObj.homerooms || jsonUrl; 
            lockUrl = semObj.locked || lockUrl; 
            lockP8Url = semObj.lockedP8 || lockP8Url; 
            currentP8Image = semObj.p8Image || ''; 
        } 
    } 

    try { 
        const response = await fetch(csvUrl); 
        if (!response.ok) throw new Error(`HTTP 錯誤 ${response.status}`); 
        
        const buffer = await response.arrayBuffer(); 
        const decoder = new TextDecoder('utf-8'); 
        let csvText = decoder.decode(buffer); 
        if (csvText.charCodeAt(0) === 0xFEFF) { 
            csvText = csvText.slice(1); 
        } 

        try { 
            const hmRes = await fetch(jsonUrl); 
            if (hmRes.ok) homeroomData = await hmRes.json(); 
            else homeroomData = {}; 
        } catch (e) { homeroomData = {}; } 

        try { 
            const lockRes = await fetch(lockUrl); 
            if (lockRes.ok) lockedData = await lockRes.json(); 
            else lockedData = {}; 
        } catch (e) { lockedData = {}; } 

        try { 
            const lockP8Res = await fetch(lockP8Url); 
            if (lockP8Res.ok) lockedDataP8 = await lockP8Res.json(); 
            else lockedDataP8 = {}; 
        } catch (e) { lockedDataP8 = {}; } 

        const parsed = parseCSV(csvText); 
        if (parsed.length === 0) throw new Error('CSV 資料為空'); 

        scheduleData = parsed; 
        buildCategories(); 
        populateQueryUI(); 
        isLoggedIn = true; 

        const badge = document.getElementById('currentSemester'); 
        if (badge) badge.textContent = semLabel || ''; 

        if (loadingOverlay) loadingOverlay.classList.remove('show'); 
        showView('queryView'); 

    } catch (err) { 
        if (loadingOverlay) loadingOverlay.classList.remove('show'); 
        console.error(err); 
        const errEl = document.getElementById('loginError'); 
        if (errEl) errEl.textContent = `載入失敗：${err.message}。請確認 CSV/JSON 檔案路徑。`; 
    } 
} 

/* ── 輔助函式：判斷是否綁課 ───────────────────────────────── */ 
function isSubjectLocked(className, subjectName, period) { 
    if (!className || !subjectName) return false; 

    const currentLockData = (period === 8) ? lockedDataP8 : lockedData; 
    if (!currentLockData) return false; 

    const cleanClass = className.trim(); 
    const numClass = className.replace(/\D/g, '');  
    const cleanSubj = normalizeSubject(subjectName); 

    const rules = currentLockData[numClass] || currentLockData[cleanClass] || currentLockData[className]; 
    if (!rules) return false; 

    return rules.includes('ALL') || rules.includes(cleanSubj) || rules.includes(subjectName.trim()); 
} 

/* ── CSV 解析 ─────────────────────────────────────────────── */ 
function splitCSVLine(line) { 
    const result = []; 
    let cur = '', inQ = false; 
    for (let i = 0; i < line.length; i++) { 
        const c = line[i]; 
        if (c === '"') { inQ = !inQ; } 
        else if (c === ',' && !inQ) { result.push(cur); cur = ''; } 
        else { cur += c; } 
    } 
    result.push(cur); 
    return result; 
} 

function parseCSV(text) { 
    const lines = text.replace(/\r/g, '').split('\n').filter(l => l.trim()); 
    if (lines.length === 0) return []; 
    const headers = splitCSVLine(lines[0]); 
    return lines.slice(1).map(line => { 
        const vals = splitCSVLine(line); 
        const obj = {}; 
        headers.forEach((h, i) => obj[h.trim()] = (vals[i] || '').trim()); 
        return obj; 
    }).filter(r => r.teachername); 
} 

/* ═══════════════════════════════════════════════════════════
    建立分類資料 (依指定班級數字範圍精確分類)
═══════════════════════════════════════════════════════════ */ 
function buildCategories() { 
    const allClasses = new Set(); 
    const PERIODS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]; 
    
    scheduleData.forEach(row => { 
        for (let d = 1; d <= 5; d++) { 
            for (let p of PERIODS) { 
                const classStr = row[`c${d}${p}`]; 
                if (classStr) { 
                    classStr.split(/[\s/]+/).forEach(cls => { 
                        cls = cls.trim(); 
                        if (cls) allClasses.add(cls); 
                    }); 
                } 
            }
            // 午休班級欄位：c1n～c5n
            const lunchClass = row[`c${d}n`];
            if (lunchClass) {
                lunchClass.split(/[\s/]+/).forEach(cls => {
                    cls = cls.trim();
                    if (cls) allClasses.add(cls);
                });
            }
        }
    }); 

    if (homeroomData) { 
        Object.keys(homeroomData).forEach(cls => { 
            if (cls && cls.trim()) allClasses.add(cls.trim()); 
        }); 
    } 

    classGroups = { '七年級': [], '八年級': [], '九年級': [], '特殊班': [] }; 
    
    [...allClasses].forEach(cls => { 
        const classNum = parseInt(cls.replace(/\D/g, ''), 10); 
        
        if (classNum >= 701 && classNum <= 710) { 
            classGroups['七年級'].push(cls); 
        } else if (classNum >= 801 && classNum <= 812) { 
            classGroups['八年級'].push(cls); 
        } else if (classNum >= 901 && classNum <= 912) { 
            classGroups['九年級'].push(cls); 
        } else { 
            classGroups['特殊班'].push(cls); 
        } 
    }); 

    ['七年級', '八年級', '九年級', '特殊班'].forEach(g => { 
        classGroups[g].sort((a, b) => { 
            const numA = parseInt(a.replace(/\D/g, '')) || 0; 
            const numB = parseInt(b.replace(/\D/g, '')) || 0; 
            if (numA !== numB) return numA - numB; 
            return a.localeCompare(b, 'zh-TW'); 
        }); 
    }); 

    subjectTeachers = {}; 
    scheduleData.forEach(row => { 
        for (let d = 1; d <= 5; d++) { 
            for (let p of PERIODS_ALL) { 
                const subj = row[`s${d}${p}`]; 
                if (!subj) continue; 
                subj.split('/').forEach(s => { 
                    const base = normalizeSubject(s); 
                    if (base) { 
                        if (!subjectTeachers[base]) subjectTeachers[base] = new Set(); 
                        subjectTeachers[base].add(row.teachername); 
                    } 
                }); 
            }
            // 午休科目欄位：s1n～s5n
            const lunchSubject = row[`s${d}n`];
            if (lunchSubject) {
                lunchSubject.split('/').forEach(s => {
                    const base = normalizeSubject(s);
                    if (base) {
                        if (!subjectTeachers[base]) subjectTeachers[base] = new Set();
                        subjectTeachers[base].add(row.teachername);
                    }
                });
            }
        }
    });
    Object.keys(subjectTeachers).forEach(k => { 
        subjectTeachers[k] = [...subjectTeachers[k]].sort(); 
    }); 
} 

/**
 * 輔助函式：去除科目尾綴字眼 (如: 輔導、加強)
 * 修正：若完全等於「輔導」或「加強」，則保留原名
 */
function normalizeSubject(subj) { 
    const trimmed = (subj || '').trim();
    
    if (trimmed === '輔導' || trimmed === '加強') {
        return trimmed;
    }
    
    return trimmed.replace(/輔導$/, '').replace(/加強$/, '').trim(); 
}

/* 任教科目排列順序（科目選單與該班其他空堂教師共用）：
   置頂科目照清單順序，其餘依第一字筆劃由少至多 */
const TOP_SUBJECTS = ['國語文', '英語文', '本土語文', '數學', '生物', '地理', '歷史', '公民與社會', '理化', '地球科學', '輔導', '家政', '童軍', '生活科技', '資訊科技', '音樂', '視覺藝術', '表演藝術', '體育', '健康教育'];
const subjectStrokeCollator = new Intl.Collator('zh-TW-u-co-stroke', { numeric: true });

function compareSubjects(a, b) {
    const indexA = TOP_SUBJECTS.indexOf(a);
    const indexB = TOP_SUBJECTS.indexOf(b);
    if (indexA !== -1 && indexB !== -1) return indexA - indexB;
    if (indexA !== -1) return -1;
    if (indexB !== -1) return 1;
    return subjectStrokeCollator.compare(a, b);
}

/* 該班其他空堂教師排序：先依任教科目順序（多科取最前面一科），同科再依姓名 */
function sortOtherTeacherEntries(otherMap) {
    return [...otherMap.entries()]
        .map(([teacher, subjs]) => [teacher, [...subjs].sort(compareSubjects)])
        .sort((a, b) => compareSubjects(a[1][0], b[1][0]) ||
            a[0].localeCompare(b[0], 'zh-TW'));
}

/* ═══════════════════════════════════════════════════════════
    填充查詢 UI
═══════════════════════════════════════════════════════════ */ 
function populateQueryUI() { 
    populateGradeSelect('sel7',  classGroups['七年級']); 
    populateGradeSelect('sel8',  classGroups['八年級']); 
    populateGradeSelect('sel9',  classGroups['九年級']); 
    populateGradeSelect('selSp', classGroups['特殊班']); 

    const subjectSels = ['subjectSelect']
        .map(id => document.getElementById(id)).filter(Boolean); 
    if (subjectSels.length) { 
        subjectSels.forEach(sel => { sel.innerHTML = '<option value="">— 選擇科目 —</option>'; }); 

        // 科目順序與該班其他空堂教師共用 compareSubjects
        const sortedSubjects = Object.keys(subjectTeachers).sort(compareSubjects);

        // 3. 將排序後的科目渲染至下拉選單
        const leaveDl = document.getElementById('leaveSubjectOptions');
        if (leaveDl) {
            leaveDl.innerHTML = '';
            sortedSubjects.forEach(s => {
                const opt = document.createElement('option');
                opt.value = s;
                leaveDl.appendChild(opt);
            });
        }
        sortedSubjects.forEach(s => {
            subjectSels.forEach(sel => {
                const opt = document.createElement('option'); 
                opt.value = s; 
                opt.textContent = s; 
                sel.appendChild(opt); 
            });
        });
    } 
} 

function populateGradeSelect(selId, classes) { 
    const sel = document.getElementById(selId); 
    if (!sel) return; 
    sel.innerHTML = '<option value="">— 選擇班級 —</option>'; 
    (classes || []).forEach(cls => { 
        const opt = document.createElement('option'); 
        opt.value = cls; opt.textContent = cls; 
        sel.appendChild(opt); 
    }); 
} 

/* ═══════════════════════════════════════════════════════════
    Tab 切換
═══════════════════════════════════════════════════════════ */ 
/* 巡堂課表獨立代碼驗證介面 */
function normalizePatrolCode(code) {
    return String(code || '').trim().toUpperCase();
}

function isValidPatrolCode(code) {
    return /^[A-Z0-9]{4,6}$/.test(normalizePatrolCode(code));
}

// 呼叫計數器 Apps Script 的巡堂代碼功能（patrolLogin / changePatrolCode）
async function patrolCodeApi(params) {
    const url = `${GAS_WEB_APP_URL}?${new URLSearchParams(params).toString()}`;
    const response = await fetch(url);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.json();
}

function ensurePatrolAuthUI() {
    if (!document.getElementById('patrolAuthStyle')) {
        const style = document.createElement('style');
        style.id = 'patrolAuthStyle';
        style.textContent = `
            #patrolAuthOverlay,#patrolCodeChangeOverlay{position:fixed;inset:0;z-index:99999;display:none;align-items:center;justify-content:center;padding:20px;background:rgba(15,23,42,.55)}
            #patrolAuthOverlay.show,#patrolCodeChangeOverlay.show{display:flex}
            #patrolAuthCard,#patrolCodeChangeCard{width:min(100%,390px);box-sizing:border-box;background:#fff;border-radius:18px;padding:28px 24px;box-shadow:0 18px 55px rgba(0,0,0,.22)}
            #patrolAuthCard h3,#patrolCodeChangeCard h3{margin:0 0 8px;color:#0369a1;font-size:1.35rem}
            #patrolAuthCard p,#patrolCodeChangeCard p{margin:0 0 18px;color:#64748b}
            #patrolCodeChangeCard label{display:block;margin:0 0 6px;color:#334155;font-weight:700}
            .patrol-code-input{box-sizing:border-box;width:100%;padding:13px 14px;margin:0 0 12px;border:1px solid #cbd5e1;border-radius:9px;font-size:1.1rem;letter-spacing:.18em;text-align:center;text-transform:uppercase}
            #patrolAuthError,#patrolCodeChangeError{min-height:24px;color:#dc2626;margin-top:8px;font-size:.92rem}
            #patrolCodeChangeSuccess{min-height:24px;color:#15803d;margin-top:8px;font-size:.92rem;font-weight:700}
            #patrolAuthSubmit,#patrolCodeChangeSubmit{width:100%;border:0;border-radius:9px;padding:13px;color:white;background:#0284c7;font-size:1rem;font-weight:700;cursor:pointer}
            #patrolAuthSubmit:disabled,#patrolCodeChangeSubmit:disabled{opacity:.55;cursor:not-allowed}
            #patrolCodeChangeCancel{width:100%;border:1px solid #cbd5e1;border-radius:9px;padding:12px;margin-top:10px;color:#334155;background:#fff;font-size:1rem;font-weight:700;cursor:pointer}
            #patrolUserBadge{display:inline-flex;margin:0 0 14px;padding:8px 13px;border-radius:999px;color:#075985;background:#e0f2fe;font-weight:700}
        `;
        document.head.appendChild(style);
    }
    if (!document.getElementById('patrolAuthOverlay')) {
        const overlay = document.createElement('div');
        overlay.id = 'patrolAuthOverlay';
        overlay.innerHTML = `
            <form id="patrolAuthCard" autocomplete="off" style="position:relative">
                <button type="button" class="auth-close" aria-label="關閉" onclick="closePatrolAuth()">✕</button>
                <h3>巡堂課表人員登入</h3>
                <p>請輸入巡堂人員專屬代碼（英數字4–6碼），登入後即可查詢巡堂課表。</p>
                <input id="patrolPassword" class="patrol-code-input" type="password" maxlength="6"
                    pattern="[A-Za-z0-9]{4,6}" placeholder="請輸入代碼" autocomplete="off"
                    autocapitalize="characters" spellcheck="false" required>
                <div id="patrolAuthError" role="alert"></div>
                <button id="patrolAuthSubmit" type="submit">登入巡堂查詢</button>
            </form>`;
        document.body.appendChild(overlay);
        document.getElementById('patrolAuthCard').addEventListener('submit', async event => {
            event.preventDefault();
            const input = document.getElementById('patrolPassword');
            const submitBtn = document.getElementById('patrolAuthSubmit');
            const error = document.getElementById('patrolAuthError');
            const code = normalizePatrolCode(input.value);
            if (!isValidPatrolCode(code)) {
                error.textContent = '代碼格式不正確，請輸入英數字4–6碼。';
                input.select();
                return;
            }
            error.textContent = '';
            submitBtn.disabled = true;
            submitBtn.textContent = '登入驗證中…';
            try {
                const data = await patrolCodeApi({ action: 'patrolLogin', code });
                if (!data || !data.success || !data.officer) {
                    patrolAuthAttempts++;
                    if (patrolAuthAttempts >= 3) {
                        overlay.classList.remove('show');
                        input.value = '';
                        error.textContent = '';
                        alert('代碼輸入錯誤已達 3 次，登入視窗已關閉。');
                        switchTab('class');
                        return;
                    }
                    error.textContent = ((data && data.message) || '代碼錯誤，請確認後重新輸入。') +
                        `（已錯誤 ${patrolAuthAttempts} 次，3 次將關閉視窗）`;
                    input.select();
                    return;
                }
                patrolAuthenticated = true;
                currentPatrolOfficer = data.officer;
                overlay.classList.remove('show');
                input.value = '';
                updatePatrolOfficerBadge();
                switchTab('patrol');
                applyPatrolDefaultNow();
            } catch (err) {
                console.error('巡堂代碼驗證失敗:', err);
                error.textContent = '無法連線驗證代碼，請確認網路後再試一次。';
            } finally {
                submitBtn.disabled = false;
                submitBtn.textContent = '登入巡堂查詢';
            }
        });
    }
    updatePatrolOfficerBadge();
}

function updatePatrolOfficerBadge() {
    const panel = document.getElementById('panelPatrol');
    if (!panel) return;

    // 人員資訊與查詢按鈕共用同一列，按鈕位於原畫面紅框位置
    let bar = document.getElementById('patrolHeaderBar');
    if (!bar) {
        bar = document.createElement('div');
        bar.id = 'patrolHeaderBar';
        bar.style.cssText = 'display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;width:100%;margin:0 0 16px;';
        panel.insertBefore(bar, panel.firstChild);
    }

    let badge = document.getElementById('patrolUserBadge');
    if (!badge) {
        badge = document.createElement('div');
        badge.id = 'patrolUserBadge';
        badge.style.cssText = 'display:inline-flex;margin:0;padding:8px 13px;border-radius:999px;color:#075985;background:#e0f2fe;font-weight:700;';
        bar.appendChild(badge);
    }
    badge.textContent = currentPatrolOfficer ? `巡堂人員：${currentPatrolOfficer}` : '巡堂人員：尚未登入';

    let actions = document.getElementById('patrolHeaderActions');
    if (!actions) {
        actions = document.createElement('div');
        actions.id = 'patrolHeaderActions';
        actions.style.cssText = 'display:flex;gap:10px;flex-wrap:wrap;';
        bar.appendChild(actions);
    }

    let changeBtn = document.getElementById('patrolCodeChangeBtn');
    if (!changeBtn) {
        changeBtn = document.createElement('button');
        changeBtn.id = 'patrolCodeChangeBtn';
        changeBtn.type = 'button';
        changeBtn.textContent = '🔑 更改代碼';
        changeBtn.style.cssText = 'border:2px solid #0284c7;border-radius:9px;padding:9px 18px;background:#fff;color:#0284c7;font-size:16px;font-weight:700;cursor:pointer;';
        changeBtn.addEventListener('click', openPatrolCodeChange);
        actions.appendChild(changeBtn);
    }
    changeBtn.disabled = !patrolAuthenticated;
    changeBtn.style.opacity = patrolAuthenticated ? '1' : '.55';
    changeBtn.style.cursor = patrolAuthenticated ? 'pointer' : 'not-allowed';

    let queryBtn = document.getElementById('patrolLogQueryBtn');
    if (!queryBtn) {
        queryBtn = document.createElement('button');
        queryBtn.id = 'patrolLogQueryBtn';
        queryBtn.type = 'button';
        queryBtn.textContent = '📋 巡堂紀錄查詢';
        queryBtn.style.cssText = 'border:2px solid #0284c7;border-radius:9px;padding:9px 18px;background:#fff;color:#0284c7;font-size:16px;font-weight:700;cursor:pointer;';
        queryBtn.addEventListener('click', openPatrolLogQuery);
        actions.appendChild(queryBtn);
    }
    queryBtn.disabled = !patrolAuthenticated;
    queryBtn.style.opacity = patrolAuthenticated ? '1' : '.55';
    queryBtn.style.cursor = patrolAuthenticated ? 'pointer' : 'not-allowed';
}

let patrolAuthAttempts = 0;
function openPatrolAuth() {
    patrolAuthAttempts = 0;
    ensurePatrolAuthUI();
    const overlay = document.getElementById('patrolAuthOverlay');
    const error = document.getElementById('patrolAuthError');
    if (error) error.textContent = '';
    if (overlay) overlay.classList.add('show');
    document.getElementById('patrolPassword')?.focus();
}

/* 巡堂人員更改自己的登入代碼（英數字4–6碼，不分大小寫） */
function ensurePatrolCodeChangeUI() {
    ensurePatrolAuthUI();
    if (document.getElementById('patrolCodeChangeOverlay')) return;
    const overlay = document.createElement('div');
    overlay.id = 'patrolCodeChangeOverlay';
    overlay.innerHTML = `
        <form id="patrolCodeChangeCard" autocomplete="off">
            <h3>更改巡堂登入代碼</h3>
            <p id="patrolCodeChangeOfficer"></p>
            <label for="patrolCurrentCode">目前代碼</label>
            <input id="patrolCurrentCode" class="patrol-code-input" type="password" maxlength="6"
                pattern="[A-Za-z0-9]{4,6}" placeholder="目前代碼" autocomplete="off"
                autocapitalize="characters" spellcheck="false" required>
            <label for="patrolNewCode">新代碼（英數字4–6碼）</label>
            <input id="patrolNewCode" class="patrol-code-input" type="password" maxlength="6"
                pattern="[A-Za-z0-9]{4,6}" placeholder="新代碼" autocomplete="off"
                autocapitalize="characters" spellcheck="false" required>
            <label for="patrolNewCodeConfirm">再次輸入新代碼</label>
            <input id="patrolNewCodeConfirm" class="patrol-code-input" type="password" maxlength="6"
                pattern="[A-Za-z0-9]{4,6}" placeholder="再次輸入新代碼" autocomplete="off"
                autocapitalize="characters" spellcheck="false" required>
            <div id="patrolCodeChangeError" role="alert"></div>
            <div id="patrolCodeChangeSuccess" role="status"></div>
            <button id="patrolCodeChangeSubmit" type="submit">確認更改</button>
            <button id="patrolCodeChangeCancel" type="button">取消</button>
        </form>`;
    document.body.appendChild(overlay);

    const close = () => {
        overlay.classList.remove('show');
        ['patrolCurrentCode', 'patrolNewCode', 'patrolNewCodeConfirm']
            .forEach(id => { document.getElementById(id).value = ''; });
        document.getElementById('patrolCodeChangeError').textContent = '';
        document.getElementById('patrolCodeChangeSuccess').textContent = '';
        const submitBtn = document.getElementById('patrolCodeChangeSubmit');
        submitBtn.disabled = false;
        submitBtn.textContent = '確認更改';
    };
    document.getElementById('patrolCodeChangeCancel').addEventListener('click', close);

    document.getElementById('patrolCodeChangeCard').addEventListener('submit', async event => {
        event.preventDefault();
        const error = document.getElementById('patrolCodeChangeError');
        const success = document.getElementById('patrolCodeChangeSuccess');
        const submitBtn = document.getElementById('patrolCodeChangeSubmit');
        const currentCode = normalizePatrolCode(document.getElementById('patrolCurrentCode').value);
        const newCode = normalizePatrolCode(document.getElementById('patrolNewCode').value);
        const confirmCode = normalizePatrolCode(document.getElementById('patrolNewCodeConfirm').value);
        error.textContent = '';
        success.textContent = '';
        if (!isValidPatrolCode(currentCode) || !isValidPatrolCode(newCode)) {
            error.textContent = '代碼格式不正確，請輸入英數字4–6碼。';
            return;
        }
        if (newCode !== confirmCode) {
            error.textContent = '兩次輸入的新代碼不一致，請重新輸入。';
            document.getElementById('patrolNewCodeConfirm').select();
            return;
        }
        if (newCode === currentCode) {
            error.textContent = '新代碼不可與目前代碼相同。';
            return;
        }
        submitBtn.disabled = true;
        submitBtn.textContent = '更改中…';
        try {
            const data = await patrolCodeApi({
                action: 'changePatrolCode',
                officer: currentPatrolOfficer,
                currentCode,
                newCode
            });
            if (!data || !data.success) {
                error.textContent = (data && data.message) || '更改失敗，請確認後再試一次。';
                return;
            }
            ['patrolCurrentCode', 'patrolNewCode', 'patrolNewCodeConfirm']
                .forEach(id => { document.getElementById(id).value = ''; });
            success.textContent = '✅ 代碼已更改，下次登入請使用新代碼。';
            submitBtn.textContent = '已完成';
            setTimeout(close, 1600);
        } catch (err) {
            console.error('更改巡堂代碼失敗:', err);
            error.textContent = '無法連線更改代碼，請確認網路後再試一次。';
        } finally {
            submitBtn.disabled = false;
            if (submitBtn.textContent === '更改中…') submitBtn.textContent = '確認更改';
        }
    });
}

function openPatrolCodeChange() {
    if (!patrolAuthenticated || !currentPatrolOfficer) {
        alert('請先登入巡堂人員帳號。');
        return;
    }
    ensurePatrolCodeChangeUI();
    document.getElementById('patrolCodeChangeOfficer').textContent =
        `目前登入：${currentPatrolOfficer}。更改後，下次登入請使用新代碼。`;
    document.getElementById('patrolCodeChangeOverlay').classList.add('show');
    document.getElementById('patrolCurrentCode')?.focus();
}

/* ── 請假排代開放人員登入（與巡堂代碼分開驗證，3次錯誤關閉視窗） ── */
let leaveAuthenticated = false;
let currentLeaveOfficer = '';
let leaveAuthAttempts = 0;
async function leaveAuthApi(payload) {
    const resp = await fetch(CONFIG.LEAVE_API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(payload)
    });
    return resp.json();
}
function ensureLeaveAuthUI() {
    ensurePatrolAuthUI(); // 共用登入視窗樣式
    if (!document.getElementById('leaveAuthOverlay')) {
        const overlay = document.createElement('div');
        overlay.id = 'leaveAuthOverlay';
        overlay.innerHTML = `
            <form id="leaveAuthCard" autocomplete="off" style="position:relative">
                <button type="button" class="auth-close" aria-label="關閉" onclick="closeLeaveAuth()">✕</button>
                <h3>請假排代人員登入</h3>
                <p>本模組僅開放部分行政人員操作，請輸入您的專屬密碼（英數字4–6碼）。</p>
                <input id="leavePassword" class="patrol-code-input" type="password" maxlength="6"
                    pattern="[A-Za-z0-9]{4,6}" placeholder="請輸入密碼" autocomplete="off"
                    autocapitalize="characters" spellcheck="false" required>
                <div id="leaveAuthError" role="alert"></div>
                <button id="leaveAuthSubmit" type="submit">登入請假排代</button>
            </form>`;
        overlay.style.cssText = 'position:fixed;inset:0;z-index:99999;display:none;align-items:center;justify-content:center;padding:20px;background:rgba(15,23,42,.55)';
        document.body.appendChild(overlay);
        const card = document.getElementById('leaveAuthCard');
        card.style.cssText = 'position:relative;width:min(100%,390px);box-sizing:border-box;background:#fff;border-radius:18px;padding:28px 24px;box-shadow:0 18px 55px rgba(0,0,0,.22)';
        card.querySelector('h3').style.cssText = 'margin:0 0 8px;color:#0369a1;font-size:1.35rem';
        card.querySelector('p').style.cssText = 'margin:0 0 18px;color:#64748b';
        document.getElementById('leaveAuthError').style.cssText = 'min-height:24px;color:#dc2626;margin-top:8px;font-size:.92rem';
        document.getElementById('leaveAuthSubmit').style.cssText = 'width:100%;border:0;border-radius:9px;padding:13px;color:white;background:#0284c7;font-size:1rem;font-weight:700;cursor:pointer';
        card.addEventListener('submit', async event => {
            event.preventDefault();
            const input = document.getElementById('leavePassword');
            const error = document.getElementById('leaveAuthError');
            const code = input.value.trim().toUpperCase();
            if (!/^[A-Z0-9]{4,6}$/.test(code)) {
                error.textContent = '密碼格式不正確，請輸入英數字4–6碼。';
                input.select(); return;
            }
            error.textContent = '';
            try {
                const data = await leaveAuthApi({ action: 'leaveLogin', code });
                if (!data || !data.success) {
                    leaveAuthAttempts++;
                    if (leaveAuthAttempts >= 3) {
                        overlay.style.display = 'none';
                        input.value = ''; error.textContent = '';
                        alert('密碼輸入錯誤已達 3 次，登入視窗已關閉。');
                        switchTab('class');
                        return;
                    }
                    error.textContent = ((data && data.message) || '密碼錯誤。') +
                        `（已錯誤 ${leaveAuthAttempts} 次，3 次將關閉視窗）`;
                    input.select(); return;
                }
                leaveAuthenticated = true;
                currentLeaveOfficer = data.officer;
                sessionStorage.setItem('leaveOfficerCode', code);
                overlay.style.display = 'none';
                input.value = '';
                updateLeaveOfficerBadge();
                switchTab('leave');
            } catch (err) {
                error.textContent = '無法連線驗證密碼，請確認網路後再試一次。';
            }
        });
    }
}
function openLeaveAuth() {
    leaveAuthAttempts = 0;
    ensureLeaveAuthUI();
    document.getElementById('leaveAuthError').textContent = '';
    document.getElementById('leaveAuthOverlay').style.display = 'flex';
    document.getElementById('leavePassword')?.focus();
}
function updateLeaveOfficerBadge() {
    const panel = document.getElementById('panelLeave');
    if (!panel) return;
    let bar = document.getElementById('leaveOfficerBar');
    if (!bar) {
        bar = document.createElement('div');
        bar.id = 'leaveOfficerBar';
        bar.style.cssText = 'display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin:0 0 14px;';
        panel.insertBefore(bar, panel.firstChild);
    }
    bar.innerHTML = `<span style="display:inline-flex;padding:8px 13px;border-radius:999px;color:#075985;background:#e0f2fe;font-weight:700;">排代操作人員：${escText(currentLeaveOfficer || '尚未登入')}</span>
        <button class="btn btn-primary" style="padding:12px 28px;font-size:1.1rem" onclick="openFeeCalc()">兼代課費用計算</button>
        <button class="btn btn-secondary btn-sm" onclick="changeLeaveCode()">🔑 更改密碼</button>`;
}
async function changeLeaveCode() {
    const current = sessionStorage.getItem('leaveOfficerCode') || '';
    const newCode = (prompt('請輸入新密碼（英數字4–6碼）：') || '').trim().toUpperCase();
    if (!newCode) return;
    if (!/^[A-Z0-9]{4,6}$/.test(newCode)) { alert('新密碼需為英數字4–6碼。'); return; }
    const again = (prompt('請再輸入一次新密碼確認：') || '').trim().toUpperCase();
    if (again !== newCode) { alert('兩次輸入不一致，未更改。'); return; }
    try {
        const data = await leaveAuthApi({ action: 'leaveChangeCode', code: current, newCode });
        if (data.success) {
            sessionStorage.setItem('leaveOfficerCode', newCode);
            alert('✅ ' + data.message);
        } else alert('❌ ' + data.message);
    } catch (err) { alert('❌ 連線失敗：' + err.message); }
}

function switchTab(tab) {
    if (tab === 'patrol' && !patrolAuthenticated) { openPatrolAuth(); return; }
    if (tab === 'leave' && !leaveAuthenticated) { openLeaveAuth(); return; }
    const tabs = {
        class: ['tabClass', 'panelClass'],
        teacher: ['tabTeacher', 'panelTeacher'],
        patrol: ['tabPatrol', 'panelPatrol'],
        leave: ['tabLeave', 'panelLeave']
    };
    if (tab === 'leave') initLeavePanel();
    Object.entries(tabs).forEach(([key, ids]) => {
        const tabEl = document.getElementById(ids[0]);
        const panelEl = document.getElementById(ids[1]);
        if (tabEl) tabEl.classList.toggle('active', tab === key);
        if (panelEl) panelEl.classList.toggle('hidden', tab !== key);
    });
} 

/* ═══════════════════════════════════════════════════════════
    班級查詢
═══════════════════════════════════════════════════════════ */ 
function setupGradeSelects() { 
    const gradeMap = { 
        sel7:  ['sel8', 'sel9', 'selSp'], 
        sel8:  ['sel7', 'sel9', 'selSp'], 
        sel9:  ['sel7', 'sel8', 'selSp'], 
        selSp: ['sel7', 'sel8', 'sel9'] 
    }; 
    Object.entries(gradeMap).forEach(([id, others]) => { 
        const el = document.getElementById(id); 
        if (!el || el.dataset.bound) return; 
        el.dataset.bound = "true"; 
        el.addEventListener('change', () => { 
            if (el.value) others.forEach(oid => { 
                const oe = document.getElementById(oid); 
                if (oe) oe.value = ''; 
            }); 
            const ce = document.getElementById('classError'); 
            if (ce) ce.textContent = ''; 
        }); 
    }); 
} 

function resetGradeSelects() { 
    ['sel7', 'sel8', 'sel9', 'selSp'].forEach(id => { 
        const el = document.getElementById(id); 
        if (el) el.value = ''; 
    }); 
    const ce = document.getElementById('classError'); 
    if (ce) ce.textContent = ''; 
    const te = document.getElementById('teacherError'); 
    if (te) te.textContent = ''; 
} 

function submitClassQuery() { 
    const cls = ['sel7', 'sel8', 'sel9', 'selSp'] 
        .map(id => document.getElementById(id)?.value) 
        .find(v => v); 
    if (!cls) { 
        const ce = document.getElementById('classError'); 
        if (ce) ce.textContent = '請先選擇一個班級'; 
        return; 
    } 
    navHistory = []; 
    incrementViewCounter(); 
    displayClassSchedule(cls); 
} 

/* ═══════════════════════════════════════════════════════════
    教師查詢
═══════════════════════════════════════════════════════════ */ 
function onSubjectChange() { 
    const subjSel = document.getElementById('subjectSelect'); 
    const teacherSel = document.getElementById('teacherSelect'); 
    if (!subjSel || !teacherSel) return; 
    
    const subj = subjSel.value; 
    teacherSel.innerHTML = '<option value="">— 選擇教師 —</option>'; 
    if (!subj) return; 
    
    (subjectTeachers[subj] || []).forEach(t => { 
        const opt = document.createElement('option'); 
        opt.value = t; opt.textContent = t; 
        teacherSel.appendChild(opt); 
    }); 
    const te = document.getElementById('teacherError'); 
    if (te) te.textContent = ''; 
} 

function submitTeacherQuery() { 
    const teacherSel = document.getElementById('teacherSelect'); 
    const teacher = teacherSel ? teacherSel.value : ''; 
    if (!teacher) { 
        const te = document.getElementById('teacherError'); 
        if (te) te.textContent = '請先選擇科目與教師'; 
        return; 
    } 
    navHistory = []; 
    incrementViewCounter(); 
    displayTeacherSchedule(teacher); 
} 

/* ═══════════════════════════════════════════════════════════
    顯示課表
═══════════════════════════════════════════════════════════ */ 

/* ═══════════════════════════════════════════════════════════
   巡堂課表查詢：讀取 teachername、s{星期}{節次}、c{星期}{節次}
═══════════════════════════════════════════════════════════ */
/* 依當下時間預設巡堂星期與節次：
   上課中→該節；下課→下一節；午休→第5節；早修/第1節前→第1節；
   第8節結束後→第8節；週末→週一第1節 */
function getPatrolDefaultByTime(now) {
    const d = now || new Date();
    const dow = d.getDay(); // 0=週日, 6=週六
    if (dow === 0 || dow === 6) return { day: 1, period: 1, status: 'weekend' };
    const day = dow; // 週一=1 ... 週五=5
    const mins = d.getHours() * 60 + d.getMinutes();
    const toMins = t => { const [h, m] = String(t).split(':').map(Number); return h * 60 + m; };
    const times = (typeof CONFIG !== 'undefined' && CONFIG.PERIOD_TIMES) || {};
    const lunch = times.lunch;
    if (lunch && mins >= toMins(lunch.start) && mins < toMins(lunch.end)) {
        return { day, period: 5, status: 'lunch' };
    }
    for (let p = 1; p <= 8; p++) {
        const t = times[p];
        if (!t) continue;
        if (mins < toMins(t.start)) return { day, period: p, status: p === 1 ? 'beforeFirst' : 'break' };
        if (mins < toMins(t.end)) return { day, period: p, status: 'inClass' };
    }
    return { day, period: 8, status: 'afterSchool' };
}

function applyPatrolDefaultNow() {
    const now = new Date();
    const def = getPatrolDefaultByTime(now);
    const daySel = document.getElementById('patrolDaySelect');
    const periodSel = document.getElementById('patrolPeriodSelect');
    if (daySel) daySel.value = String(def.day);
    if (periodSel) periodSel.value = String(def.period);
    const errorEl = document.getElementById('patrolError');
    if (errorEl) errorEl.textContent = '';

    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    const dayNames = ['日', '一', '二', '三', '四', '五', '六'];
    const nowText = `週${dayNames[now.getDay()]} ${hh}:${mm}`;
    let hint;
    if (def.status === 'weekend') {
        hint = `今天是${nowText}，非上課日，已預設為星期一第1節，可自行更改查詢。`;
    } else if (def.status === 'afterSchool') {
        hint = `現在是${nowText}，已放學（非上課時間），已預設為星期${DAYS[def.day - 1]}第8節，可自行更改查詢。`;
    } else if (def.status === 'lunch') {
        hint = `已依現在時間 ${nowText}（午休）預設為星期${DAYS[def.day - 1]}第5節，可自行更改查詢。`;
    } else if (def.status === 'break') {
        hint = `已依現在時間 ${nowText}（下課時間）預設為下一節：星期${DAYS[def.day - 1]}第${def.period}節，可自行更改查詢。`;
    } else if (def.status === 'beforeFirst') {
        hint = `已依現在時間 ${nowText} 預設為星期${DAYS[def.day - 1]}第1節，可自行更改查詢。`;
    } else {
        hint = `已依現在時間 ${nowText} 預設為星期${DAYS[def.day - 1]}第${def.period}節，可自行更改查詢。`;
    }

    // 查詢面板內的小提示（返回查詢頁時仍看得到）
    const panel = document.getElementById('panelPatrol');
    if (panel) {
        let hintEl = document.getElementById('patrolDefaultHint');
        if (!hintEl) {
            hintEl = document.createElement('div');
            hintEl.id = 'patrolDefaultHint';
            hintEl.style.cssText = 'margin:0 0 14px;padding:9px 13px;border-radius:9px;background:#fef9c3;color:#854d0e;font-size:.95rem;';
            const grid = panel.querySelector('.query-grid-2');
            if (grid) panel.insertBefore(hintEl, grid); else panel.appendChild(hintEl);
        }
        hintEl.textContent = `🕐 ${hint}`;
    }

    navHistory = [];
    incrementViewCounter();
    displayPatrolSchedule(def.day, def.period);

    // 結果頁上方也顯示同一行提示
    const container = document.getElementById('scheduleTableContainer');
    if (container) {
        const banner = document.createElement('div');
        banner.style.cssText = 'margin:0 0 12px;padding:9px 13px;border-radius:9px;background:#fef9c3;color:#854d0e;font-size:.95rem;text-align:left;';
        banner.textContent = `🕐 ${hint}（按「回查詢頁」可改星期與節次）`;
        container.insertBefore(banner, container.firstChild);
    }
}

function submitPatrolQuery() {
    if (!patrolAuthenticated) { openPatrolAuth(); return; }
    const day = Number(document.getElementById('patrolDaySelect')?.value || 0);
    const period = Number(document.getElementById('patrolPeriodSelect')?.value || 0);
    const errorEl = document.getElementById('patrolError');
    if (!day || !period) {
        if (errorEl) errorEl.textContent = '請選擇週間星期及節次';
        return;
    }
    if (errorEl) errorEl.textContent = '';
    navHistory = [];
    incrementViewCounter();
    displayPatrolSchedule(day, period);
}

function getPatrolGrade(className) {
    const name = String(className || '').trim();

    // 一般班級：701～799、801～899、901～999
    const n = parseInt(name.replace(/\D/g, ''), 10);
    if (n >= 701 && n <= 799) return 7;
    if (n >= 801 && n <= 899) return 8;
    if (n >= 901 && n <= 999) return 9;

    // 特殊班級依名稱前綴歸入年級
    if (/^7(?:資源|資優)/.test(name)) return 7;
    if (/^8(?:資源|資優|學扶)/.test(name)) return 8;
    if (/^9(?:資源|資優)/.test(name)) return 9;

    // 特教班依指定放在九年級區塊
    if (name === '特教班') return 9;
    return 0;
}

function formatPatrolClassName(className, grade) {
    const name = String(className || '').trim();
    const n = parseInt(name.replace(/\D/g, ''), 10);

    if (n >= 701 && n <= 999) {
        const gradeText = grade === 7 ? '七年' : grade === 8 ? '八年' : '九年';
        return `${gradeText}${n % 100}班`;
    }
    return name;
}

function displayPatrolSchedule(day, period) {
    if (!patrolAuthenticated) { openPatrolAuth(); return; }
    const gradeBuckets = { 7: new Map(), 8: new Map(), 9: new Map() };
    scheduleData.forEach(row => {
        const subject = String(row[`s${day}${period}`] || '').trim();
        const classRaw = String(row[`c${day}${period}`] || '').trim();
        if (!subject || !classRaw || !row.teachername) return;

        classRaw.split(/[\s/、,，]+/).map(x => x.trim()).filter(Boolean).forEach(className => {
            const grade = getPatrolGrade(className);
            if (!grade) return;
            const bucket = gradeBuckets[grade];
            if (!bucket.has(className)) bucket.set(className, new Set());
            bucket.get(className).add(`${subject}｜${row.teachername}`);
        });
    });

    const grades = [7, 8, 9];
    const gradeTitles = { 7: '七年級', 8: '八年級', 9: '九年級' };
    const ordered = {};
    const specialOrder = {
        7: ['7資源', '7資優'],
        8: ['8資源', '8資優', '8學扶'],
        9: ['特教班', '9資源', '9資優']
    };

    grades.forEach(g => {
        ordered[g] = [...gradeBuckets[g].entries()].sort((a, b) => {
            const aName = a[0];
            const bName = b[0];
            const aNum = parseInt(aName.replace(/\D/g, ''), 10);
            const bNum = parseInt(bName.replace(/\D/g, ''), 10);
            const aRegular = Number.isFinite(aNum) && Math.floor(aNum / 100) === g;
            const bRegular = Number.isFinite(bNum) && Math.floor(bNum / 100) === g;

            if (aRegular && bRegular) return aNum - bNum;
            if (aRegular) return -1;
            if (bRegular) return 1;

            const order = specialOrder[g] || [];
            const ai = order.indexOf(aName);
            const bi = order.indexOf(bName);
            return (ai < 0 ? 999 : ai) - (bi < 0 ? 999 : bi)
                || aName.localeCompare(bName, 'zh-TW');
        });
    });

    let table = '<table class="schedule-table patrol-table"><thead><tr>';
    grades.forEach(g => table += `<th class="patrol-grade-head grade-${g}">${gradeTitles[g]}班級</th><th class="patrol-grade-head grade-${g}">科目與教師</th>`);
    table += '</tr></thead><tbody>';
    const maxRows = Math.max(0, ...grades.map(g => ordered[g].length));
    for (let i = 0; i < maxRows; i++) {
        table += '<tr>';
        grades.forEach(g => {
            const item = ordered[g][i];
            if (!item) table += '<td class="td-empty"></td><td class="td-empty"></td>';
            else {
                const displayClass = formatPatrolClassName(item[0], g);
                const subjectTeacherText = [...item[1]].sort().join('；');
                table += `<td class="patrol-class grade-${g}-cell">
                    <button type="button" class="patrol-record-link"
                      onclick="openPatrolRecordForm(${day}, ${period}, '${escJsParam(displayClass)}', '${escJsParam(subjectTeacherText)}')"
                      style="border:0;background:transparent;color:inherit;font:inherit;font-weight:700;cursor:pointer;text-decoration:underline;text-decoration-style:dotted;text-underline-offset:4px;padding:6px 3px;">
                      ${escText(displayClass)}<span style="display:block;font-size:11px;font-weight:500;opacity:.72;">＋巡堂紀錄</span>
                    </button>
                </td>`;
                table += `<td class="patrol-detail">${[...item[1]].sort().map(escText).join('<br>')}</td>`;
            }
        });
        table += '</tr>';
    }
    if (!maxRows) table += '<tr><td colspan="6" class="patrol-no-data">此星期及節次沒有七至九年級課程資料</td></tr>';
    table += '</tbody></table>';

    if (scheduleTitle) scheduleTitle.textContent = `巡堂課表｜${currentPatrolOfficer}｜星期${DAYS[day - 1]}｜第${period}節`;
    if (scheduleTableContainer) scheduleTableContainer.innerHTML = table;
    ['prevClassBtn', 'nextClassBtn'].forEach(id => {
        const btn = document.getElementById(id);
        if (btn) btn.style.display = 'none';
    });
    pushNav('patrol', { day, period });
    showView('resultView');
    updateBackBtn();
}

function displayClassSchedule(className) { 
    currentDisplayedClass = className; 
    pushNav('class', className); 
    const cells = {}; 
    scheduleData.forEach(row => { 
        for (let d = 1; d <= 5; d++) { 
            for (let p of PERIODS_ALL) { 
                const classRaw = row[`c${d}${p}`] || ''; 
                const classes = classRaw.split(/[\s/]+/); 
                
                if (classes.includes(className) && row[`s${d}${p}`]) { 
                    const key = `${d}-${p}`; 
                    const subj = row[`s${d}${p}`]; 
                    const locked = isSubjectLocked(className, subj, p); 

                    if (!cells[key]) { 
                        cells[key] = { subject: subj, items: [row.teachername], isLocked: locked }; 
                    } else { 
                        if (!cells[key].items.includes(row.teachername)) { 
                            cells[key].items.push(row.teachername); 
                        } 
                        if (locked) cells[key].isLocked = true; 
                    } 
                } 
            }
            // 午休：sDn 為科目、cDn 為班級
            const lunchClassRaw = row[`c${d}n`] || '';
            const lunchClasses = lunchClassRaw.split(/[\s/]+/).filter(Boolean);
            const lunchSubject = row[`s${d}n`] || '';
            if (lunchClasses.includes(className) && lunchSubject) {
                const key = `${d}-n`;
                if (!cells[key]) cells[key] = { subject: lunchSubject, items: [row.teachername], isLocked: false };
                else if (!cells[key].items.includes(row.teachername)) cells[key].items.push(row.teachername);
            }
        }
    }); 
    
    const numClass = className.replace(/\D/g, ''); 
    const hmTeacher = homeroomData[className] || homeroomData[numClass] || ''; 
    const hmHtml = hmTeacher ? `<span style="font-size: 1.1rem; color: var(--text-dim, #666); margin-left: 0.5rem; font-weight: 500;">(導師：${escText(hmTeacher)})</span>` : ''; 
    
    if (scheduleTitle) scheduleTitle.innerHTML = `${escText(className)} 班課表 ${hmHtml}`; 
    if (scheduleTableContainer) scheduleTableContainer.innerHTML = buildScheduleTable(cells, 'class', className); 

    updateClassNavButtons(className); 

    showView('resultView'); 
    updateBackBtn(); 
} 

function displayTeacherSchedule(teacherName) { 
    currentDisplayedClass = ''; 
    
    const prevBtn = document.getElementById('prevClassBtn'); 
    const nextBtn = document.getElementById('nextClassBtn'); 
    if (prevBtn) prevBtn.style.display = 'none'; 
    if (nextBtn) nextBtn.style.display = 'none'; 

    pushNav('teacher', teacherName); 
    const row   = scheduleData.find(r => r.teachername === teacherName); 
    const cells = {}; 
    if (row) { 
        for (let d = 1; d <= 5; d++) { 
            for (let p of PERIODS_ALL) { 
                if (row[`s${d}${p}`]) { 
                    const key = `${d}-${p}`; 
                    const subj = row[`s${d}${p}`]; 
                    const classRaw = row[`c${d}${p}`] || ''; 
                    const classes = classRaw.split(/[\s/]+/).filter(x => x); 
                    const locked = classes.some(cls => isSubjectLocked(cls, subj, p)); 

                    cells[key] = { subject: subj, items: classes, isLocked: locked }; 
                } 
            }
            const lunchSubject = row[`s${d}n`] || '';
            if (lunchSubject) {
                const lunchClassRaw = row[`c${d}n`] || '';
                const lunchClasses = lunchClassRaw.split(/[\s/]+/).filter(Boolean);
                cells[`${d}-n`] = { subject: lunchSubject, items: lunchClasses, isLocked: false };
            }
        }
    }
    if (scheduleTitle) scheduleTitle.textContent = `${teacherName} 老師課表`; 
    if (scheduleTableContainer) scheduleTableContainer.innerHTML = buildScheduleTable(cells, 'teacher'); 

    showView('resultView'); 
    updateBackBtn(); 
} 

/* ═══════════════════════════════════════════════════════════
    建構課表 HTML (包含午休)
═══════════════════════════════════════════════════════════ */ 
function buildScheduleTable(cells, mode, currentClassName = '') { 
    const periods   = (typeof CONFIG !== 'undefined' && CONFIG.PERIOD_TIMES) || []; 
    const hasEarly  = Object.keys(cells).some(k => k.endsWith('-0')); 

    let html = '<table class="schedule-table"><thead><tr>'; 
    html += '<th class="th-period">節次</th>'; 
    DAYS.forEach(d => html += `<th>${d}</th>`); 
    html += '</tr></thead><tbody>'; 

    if (hasEarly) { 
        const et = periods[0] || { start: '07:35', end: '08:10' }; 
        html += `<tr><td class="td-period">
            <div class="period-num">早修</div>
            <div class="period-time">${escText(et.start)}<br>${escText(et.end)}</div>
        </td>`; 
        for (let d = 1; d <= 5; d++) { 
            html += renderCell(cells[`${d}-0`], mode, d, 0, currentClassName); 
        } 
        html += '</tr>'; 
    } 

    for (let p = 1; p <= 8; p++) { 
        if (p === 5) { 
            const lunchTime = periods['lunch'] || { start: '12:20', end: '13:00' }; 
            html += `<tr class="tr-break">
                <td class="td-period">
                    <div class="period-num">午休</div>
                    <div class="period-time">${escText(lunchTime.start)}<br>${escText(lunchTime.end)}</div>
                </td>
                `;
            for (let d = 1; d <= 5; d++) {
                html += renderCell(cells[`${d}-n`], mode, d, 'n', currentClassName);
            }
            html += '</tr>'; 
        } 

        const pt = periods[p] || { start: '', end: '' }; 
        html += `<tr class="${p === 8 ? 'period-8-row' : ''}"><td class="td-period"><div class="period-num">第${p}節</div>`; 
        if (pt.start && pt.start !== '——') { 
            html += `<div class="period-time">${escText(pt.start)}<br>${escText(pt.end)}</div>`; 
        } 
        html += '</td>'; 
        for (let d = 1; d <= 5; d++) { 
            html += renderCell(cells[`${d}-${p}`], mode, d, p, currentClassName); 
        } 
        html += '</tr>'; 
    } 

    html += '</tbody></table>'; 
    return html; 
} 

/**
 * 渲染單一課表儲存格 (TD)
 * 修正：在教師課表模式下，自動依年級為班級標籤加上動態色彩 Class
 */
function renderCell(cell, mode, day, period, currentClassName = '') { 
    if (!cell) return '<td class="td-empty"></td>'; 
    
    const itemsHtml = (cell.items || []).map(item => { 
        if (mode === 'class') { 
            return `<div class="cell-link" onclick="displayTeacherSchedule('${escJsParam(item)}')">${escText(item)}</div>`; 
        } else { 
            // 提取班級數字並判定年級色彩 class
            const classNum = parseInt(item.replace(/\D/g, ''), 10); 
            let gradeClass = 'grade-special-link'; 

            if (classNum >= 701 && classNum <= 799) {
                gradeClass = 'grade-7-link'; 
            } else if (classNum >= 801 && classNum <= 899) {
                gradeClass = 'grade-8-link'; 
            } else if (classNum >= 901 && classNum <= 999) {
                gradeClass = 'grade-9-link'; 
            }

            return `<div class="cell-link ${gradeClass}" onclick="displayClassSchedule('${escJsParam(item)}')">${escText(item)}</div>`; 
        } 
    }).join(' '); 

    let lockBadge = ''; 
    let cellClass = 'td-cell'; 

    if (cell.isLocked) { 
        if (period === 8) { 
            lockBadge = `<span class="lock-tag lock-tag-p8" title="此為第8節獨立綁課，不可調課">🔒綁課</span>`; 
            cellClass = 'td-cell cell-locked-p8'; 
        } else { 
            lockBadge = `<span class="lock-tag" title="此課程已綁定，不可調課">🔒 綁課</span>`; 
            cellClass = 'td-cell cell-locked'; 
        } 
    } 

    let subjHtml = `<div class="cell-subject">${escText(cell.subject)} ${lockBadge}</div>`; 
    if (mode === 'class' && period !== 'n') { 
        const subjClick = `onclick="showAvailableTeachers('${escJsParam(cell.subject)}', ${day}, ${period}, '${escJsParam(currentClassName)}')"` 
        subjHtml = `<div class="cell-subject clickable-subject" ${subjClick} title="點擊檢視該節空堂教師">${escText(cell.subject)} ${lockBadge}</div>`; 
    } 

    if (period === 'n') cellClass += ' td-lunch-cell';

    return `<td class="${cellClass}">
        <div class="cell-main-info">
            ${subjHtml}
            <div class="cell-items-container">${itemsHtml}</div>
        </div>
    </td>`; 
} 

/* ═══════════════════════════════════════════════════════════
    彈出視窗（Modal）邏輯：查詢該節空堂教師
═══════════════════════════════════════════════════════════ */ 
/* 空堂邏輯（班級課表點科目查詢與請假排代建議共用）：
   primaryTeachers = 同科目該節空堂教師；
   otherTeachersMap = 該班其他科目任課、該節空堂教師（值為其任教科目集合） */
function getAvailableTeachers(subject, day, period, className) { 
    const baseSubject = normalizeSubject(subject); 
    
    const EXCLUDED_OTHER_SUBJECT_TEACHERS = new Set([ 
        "李漢堂", "陳綉燕", "何嘉峻", "蔡宜婷", "周億琳", "張孟傑", "莊宗儒", 
        "許湫萍", "邱順瑜", "陳群靜", "高健雄", "吳瑩娟", "張介凡", "Divina", 
        "Jun", "侯旻汶", "何晚居", "吳相禹", "吳月雲", "蕭因伶", "張芸榛", 
        "國代", "尤靖瑜", "張詠濬", "李雪菱", "林宇涵", "林宜潔", "林菀婷", 
        "洪楷哲", "洪顧展", "洪齊成", "特教代", "盧洪恩", "簡晟軒", "莊竣麟", 
        "董祐鈞", "蔡晨虹", "蔡佩珊", "蔡鈺萱", "許錦川", "賴泓文", "趙爾梅", 
        "郭勝綸", "郭泰延", "鄭珮辰", "鄭白苹", "鄭耀宗", "蔡麗香", "蔡明芬",
        "陳國川", "張曼玲", "何嘉峻", "沈伯齡",
    ]); 

    // 資優等課程名稱含數學/理化/國語文/英文時，模糊比對普通班同科教師
    const fuzzyKey = ['數學','理化','國語文','英文','英語'].find(k => baseSubject.includes(k));
    const primaryPool = fuzzyKey
        ? [...new Set(Object.keys(subjectTeachers).filter(k => k.includes(fuzzyKey) || (fuzzyKey==='英文' && k.includes('英語')) || (fuzzyKey==='英語' && k.includes('英文'))).flatMap(k => subjectTeachers[k]))]
        : (subjectTeachers[baseSubject] || []);
    const primaryTeachers = primaryPool.filter(teacher => {
        const row = scheduleData.find(r => r.teachername === teacher);
        return row && !row[`s${day}${period}`];
    }); 

    const otherTeachersMap = new Map(); 
    
    if (className) { 
        const isP8Query = (period === 8); 
        const targetPeriods = isP8Query ? [8] : [1, 2, 3, 4, 5, 6, 7]; 

        scheduleData.forEach(row => { 
            for (let d = 1; d <= 5; d++) { 
                for (let p of targetPeriods) { 
                    const classRaw = row[`c${d}${p}`] || ''; 
                    const classes = classRaw.split(/[\s/]+/); 
                    
                    if (classes.includes(className)) { 
                        const subj = row[`s${d}${p}`]; 
                        const normSubj = normalizeSubject(subj); 
                        
                        if (
                            normSubj && 
                            normSubj !== baseSubject && 
                            !primaryTeachers.includes(row.teachername) &&
                            !EXCLUDED_OTHER_SUBJECT_TEACHERS.has(row.teachername)
                        ) { 
                            if (!row[`s${day}${period}`]) { 
                                if (!otherTeachersMap.has(row.teachername)) { 
                                    otherTeachersMap.set(row.teachername, new Set()); 
                                } 
                                otherTeachersMap.get(row.teachername).add(normSubj); 
                            } 
                        } 
                    } 
                } 
            } 
        }); 
    } 

    // 資源班/特教班：所有特教老師（姓名注記(特)）空堂皆可跨班代課
    if (className && /資源|特教/.test(className)) {
        scheduleData.forEach(row => {
            if (!row.teachername.includes('(特)') && !row.teachername.includes('（特）')) return;
            if (row[`s${day}${period}`]) return;
            if (primaryTeachers.includes(row.teachername)) return;
            if (!otherTeachersMap.has(row.teachername)) otherTeachersMap.set(row.teachername, new Set());
            for (let d = 1; d <= 5; d++) for (const pp of [0,1,2,3,4,'n',5,6,7,8]) {
                const s = normalizeSubject(row[`s${d}${pp}`] || '');
                if (s) otherTeachersMap.get(row.teachername).add(s);
            }
        });
    }

    return { baseSubject, primaryTeachers, otherTeachersMap };
}

function showAvailableTeachers(subject, day, period, className) { 
    const { baseSubject, primaryTeachers, otherTeachersMap } =
        getAvailableTeachers(subject, day, period, className);

    const periodText = period === 0 ? '早修' : `第 ${period} 節`; 
    const dayText = DAYS[day - 1] || day; 
    
    const modalTitle = document.getElementById('modalTitle'); 
    const modalBody = document.getElementById('modalBody'); 
    const modal = document.getElementById('subModal'); 

    if (modalTitle) { 
        modalTitle.textContent = `星期${dayText}${periodText} 可代課教師`; 
    } 

    if (modalBody) { 
        let html = ''; 

        html += `<div class="sub-group-title">【${escText(baseSubject)}】科空堂教師：</div>`; 
        if (primaryTeachers.length === 0) { 
            html += `<p class="no-teacher-msg">無同科空堂教師</p>`; 
        } else { 
            html += '<div class="teacher-grid" style="display:flex; flex-wrap:wrap; gap:8px; justify-content:center; margin-bottom:12px;">'; 
            primaryTeachers.forEach(t => { 
                html += `<button class="btn btn-teacher-tag btn-primary-subject" onclick="selectModalTeacher('${escJsParam(t)}')">${escText(t)}</button>`; 
            }); 
            html += '</div>'; 
        } 

        const otherSectionTitle = (period === 8) ? '該班第8節其他任課空堂教師' : '該班其他科目空堂教師'; 
        html += `<div class="sub-group-title mt-3">${otherSectionTitle}：</div>`; 
        if (otherTeachersMap.size === 0) { 
            html += `<p class="no-teacher-msg">無其他科目空堂教師</p>`; 
        } else { 
            html += '<div class="teacher-grid" style="display:flex; flex-wrap:wrap; gap:8px; justify-content:center;">'; 
            sortOtherTeacherEntries(otherTeachersMap).forEach(([t, subjs]) => { 
                const subjTags = subjs.join('、'); 
                html += `<button class="btn btn-teacher-tag btn-other-subject" onclick="selectModalTeacher('${escJsParam(t)}')" title="${escAttr(subjTags)}">${escText(t)} <span class="teacher-subj-badge">(${escText(subjTags)})</span></button>`; 
            }); 
            html += '</div>'; 
        } 

        modalBody.innerHTML = html; 
    } 

    if (modal) { 
        modal.classList.add('show'); 
        modal.style.display = 'flex'; 
    } 
} 

/* ═══════════════════════════════════════════════════════════
    請假排代建議：選日期（自動帶星期）與請假教師，
    列出當日課表每節的同科目空堂教師與該班其他空堂教師
═══════════════════════════════════════════════════════════ */
function fundingMark(teacher, weekday, period) {
    const ABBR = {'基本':'基','人事費':'人','課稅及代課費':'課','圖推':'圖','張丁和':'張','本土語文客語直播':'客','手語直播':'手','原住民語直播':'原','科技中心代課':'科','輔導團代課':'輔','不須支付':'免','第8節':'8'};
    const f = (typeof feeState !== 'undefined' && feeState.funding) || window._fundingData;
    if (!f || !f.teachers) return '';
    const t = f.teachers.find(x => x.name === teacher || x.displayName === teacher);
    if (!t) return '';
    const wd = '一二三四五'.indexOf(weekday) + 1;
    const c = (t.cells || []).find(x => x.weekday === wd && periodEq(x.period, period));
    return c && ABBR[c.source] ? `(${ABBR[c.source]})` : '';
}
function initLeavePanel() {
    if (!window._fundingData) fetch('./funding_11501.json').then(r => r.json()).then(d => { window._fundingData = d; }).catch(() => {});
    const dateEl = document.getElementById('leaveDate');
    if (dateEl && !dateEl.value) {
        const now = new Date();
        const pad = n => String(n).padStart(2, '0');
        dateEl.value = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
    }
    const dl = document.getElementById('leaveTypeOptions');
    if (dl && !dl.children.length) {
        LEAVE_TYPES.forEach(t => { const o = document.createElement('option'); o.value = t; dl.appendChild(o); });
    }
    const allDl = document.getElementById('leaveAllTeachersOptions');
    if (allDl && !allDl.children.length && scheduleData.length) {
        [...new Set(scheduleData.map(r => r.teachername).filter(Boolean))].sort()
            .forEach(t => { const o = document.createElement('option'); o.value = t; allDl.appendChild(o); });
    }
    const tDl = document.getElementById('leaveTeacherOptions');
    if (tDl && !tDl.children.length && scheduleData.length) {
        [...new Set(scheduleData.map(r => r.teachername).filter(Boolean))].sort()
            .forEach(t => { const o = document.createElement('option'); o.value = t; tDl.appendChild(o); });
    }
    loadActingTutors();
    syncLeaveActionButtons();
    renderLeaveStaging();
    renderLeaveSuggestion();
    if (!window._leaveActionWatch) {
        let lastAction = (document.getElementById('leaveActionInput')?.value || '').trim();
        window._leaveActionWatch = setInterval(() => {
            const cur = (document.getElementById('leaveActionInput')?.value || '').trim();
            if (cur !== lastAction) { lastAction = cur; renderLeaveSuggestion(); }
        }, 400);
    }
}

function onLeaveDateChange() {
    renderLeaveSuggestion();
}

let actingTutorMap = {};
async function loadActingTutors() {
    try {
        const code = sessionStorage.getItem('leaveOfficerCode') || '';
        const r = await leaveAuthApi({ action: 'actingTutors', code });
        if (r && r.success) actingTutorMap = r.actingTutors || {};
    } catch (e) { /* 讀不到就手動填 */ }
}
function autoFillActingTutor(teacher) {
    const el = document.getElementById('leaveActingTutorInput');
    if (!el || !teacher) return;
    const isTutor = Object.values(homeroomData).includes(teacher);
    if (isTutor && actingTutorMap[teacher]) el.value = actingTutorMap[teacher];
    else if (!isTutor) el.value = '';
}
function onLeaveTeacherChange() {
    const teacherSel = document.getElementById('leaveTeacherSelect');
    const subjSel = document.getElementById('leaveSubjectSelect');
    if (!teacherSel || !subjSel) return;
    const name = teacherSel.value.trim();
    if (name) {
        const all = [...new Set(scheduleData.map(r => r.teachername).filter(Boolean))];
        const exact = all.includes(name) ? name :
            (all.filter(t => t.includes(name)).length === 1 ? all.find(t => t.includes(name)) : '');
        if (exact) {
            teacherSel.value = exact;
            const counts = {};
            scheduleData.filter(r => r.teachername === exact).forEach(row => {
                for (let d = 1; d <= 5; d++) for (const p of PERIODS_ALL) {
                    const subj = row[`s${d}${p}`];
                    if (!subj) continue;
                    subj.split('/').forEach(s => {
                        const base = normalizeSubject(s);
                        if (base) counts[base] = (counts[base] || 0) + 1;
                    });
                }
            });
            const main = Object.entries(counts).sort((a, b) =>
                b[1] - a[1] || compareSubjects(a[0], b[0]))[0];
            if (main) subjSel.value = main[0];
        }
    }
    autoFillActingTutor(teacherSel.value.trim());
    renderLeaveSuggestion();
}

function onLeaveSubjectChange() {
    const subjSel = document.getElementById('leaveSubjectSelect');
    const teacherSel = document.getElementById('leaveTeacherSelect');
    if (!subjSel || !teacherSel) return;
    const subj = subjSel.value.trim();
    teacherSel.value = '';
    const dl = document.getElementById('leaveTeacherOptions');
    if (dl) {
        dl.innerHTML = '';
        const list = subjectTeachers[subj] ||
            [...new Set(scheduleData.map(r => r.teachername).filter(Boolean))].sort();
        list.forEach(t => {
            const opt = document.createElement('option');
            opt.value = t;
            dl.appendChild(opt);
        });
    }
    const le = document.getElementById('leaveError');
    if (le) le.textContent = '';
    renderLeaveSuggestion();
}

/* ── 調課對調（試用）：週課表點原課程 → 點目標節次 → 跳出原科目/老師確認 ── */
let swapSource = null;
let swapWeekOffset = 0; // {day, period, subj, cls}
function classLessonAt(cls, day, period) {
    for (const r of scheduleData) {
        const c = (r[`c${day}${period}`] || '').trim();
        if (c.split(/[\s/]+/).includes(cls)) {
            return { subject: (r[`s${day}${period}`] || '').trim(), teacher: r.teachername };
        }
    }
    return null;
}
function renderSwapPanel(row, teacher, date) {
    const resultEl = document.getElementById('leaveResult');
    const monday = new Date(date); monday.setDate(date.getDate() - ((date.getDay() + 6) % 7));
    const dateOf = day => { const d = new Date(monday); d.setDate(monday.getDate() + day - 1); return d; };
    let html = `<div class="leave-day-title">調課對調：先點 ${escText(teacher)} 要移動的課程（週課表）</div>
    <table class="schedule-table leave-table swap-table"><thead><tr><th>節次</th>` +
        [1,2,3,4,5].map(day => `<th>星期${'一二三四五'[day-1]}<br>${dateOf(day).getMonth()+1}/${dateOf(day).getDate()}</th>`).join('') +
        `</tr></thead><tbody>`;
    for (const period of [0, 1, 2, 3, 4, 'n', 5, 6, 7, 8]) {
        html += `<tr><td class="td-period">${period === 0 ? '早修' : period === 'n' ? '午休' : '第' + period + '節'}</td>`;
        for (let day = 1; day <= 5; day++) {
            const subj = (row[`s${day}${period}`] || '').trim();
            const cls = (row[`c${day}${period}`] || '').trim();
            const sel = swapSource && swapSource.day === day && swapSource.period === period;
            html += subj
                ? `<td class="swap-cell${sel ? ' swap-selected' : ''}" onclick="selectSwapSource(${day},'${period}','${escJsParam(subj)}','${escJsParam(cls)}')"><div class="cell-subject">${escText(subj)}</div><div class="leave-class">${escText(cls)}</div></td>`
                : `<td class="leave-none">—</td>`;
        }
        html += '</tr>';
    }
    html += '</tbody></table>';
    if (swapSource) {
        const cls = swapSource.cls.split(/[\s/]+/).filter(Boolean)[0];
        const tgtMonday = new Date(monday); tgtMonday.setDate(monday.getDate() + swapWeekOffset * 7);
        const tgtDateOf = day => { const d = new Date(tgtMonday); d.setDate(tgtMonday.getDate() + day - 1); return d; };
        const weekLabel = swapWeekOffset === 0 ? '當週' : swapWeekOffset > 0 ? `後 ${swapWeekOffset} 週` : `前 ${-swapWeekOffset} 週`;
        html += `<div class="leave-day-title">已選：星期${'一二三四五'[swapSource.day-1]}第${swapSource.period}節 ${escText(swapSource.subj)}／${escText(cls)}　→　點下方 ${escText(cls)} 週課表要對調的節次　<span class="swap-legend"></span> 衝堂　<span class="swap-legend swap-legend-locked"></span> 綁課<br>
        <button type="button" class="swap-week-btn" onclick="changeSwapWeek(-1)">◀ 前一週</button>
        <strong>${weekLabel}（${tgtDateOf(1).getMonth()+1}/${tgtDateOf(1).getDate()}–${tgtDateOf(5).getMonth()+1}/${tgtDateOf(5).getDate()}）</strong>
        <button type="button" class="swap-week-btn" onclick="changeSwapWeek(1)">下一週 ▶</button></div>
        <table class="schedule-table leave-table swap-table"><thead><tr><th>節次</th>` +
            [1,2,3,4,5].map(day => `<th>星期${'一二三四五'[day-1]}<br>${tgtDateOf(day).getMonth()+1}/${tgtDateOf(day).getDate()}</th>`).join('') +
            `</tr></thead><tbody>`;
        for (const period of [0, 1, 2, 3, 4, 'n', 5, 6, 7, 8]) {
            html += `<tr><td class="td-period">${period === 0 ? '早修' : period === 'n' ? '午休' : '第' + period + '節'}</td>`;
            for (let day = 1; day <= 5; day++) {
                const lesson = classLessonAt(cls, day, period);
                const isSource = swapWeekOffset === 0 && day === swapSource.day && period === swapSource.period;
                const tRow = scheduleData.find(r => r.teachername === teacher);
                const oRow = lesson ? scheduleData.find(r => r.teachername === lesson.teacher) : null;
                const conflict = lesson && !isSource && ((tRow && (tRow[`s${day}${period}`] || '').trim()) ||
                    (oRow && (oRow[`s${swapSource.day}${swapSource.period}`] || '').trim() &&
                     (oRow[`c${swapSource.day}${swapSource.period}`] || '').trim() !== cls));
                const locked = lesson && isSubjectLocked(cls, lesson.subject, period);
                html += lesson && !isSource
                    ? `<td class="swap-cell${conflict ? ' swap-conflict' : locked ? ' swap-locked' : ''}" title="${conflict ? '衝堂' : ''}${locked ? ' 綁課' : ''}" onclick="confirmSwap(${day},'${period}')"><div class="cell-subject">${locked ? '🔒 ' : ''}${escText(lesson.subject)}</div><div class="leave-class">${escText(lesson.teacher)}</div></td>`
                    : `<td class="leave-none">${isSource ? '原課程' : '—'}</td>`;
            }
            html += '</tr>';
        }
        html += '</tbody></table>';
    }
    resultEl.innerHTML = html;
}
function changeSwapWeek(delta) { swapWeekOffset += delta; renderLeaveSuggestion(); }
function selectSwapSource(day, period, subj, cls) {
    swapSource = { day, period, subj, cls }; swapWeekOffset = 0;
    renderLeaveSuggestion();
}
function confirmSwap(day, period) {
    const teacher = document.getElementById('leaveTeacherSelect')?.value || '';
    const dateEl = document.getElementById('leaveDate');
    const [y, m, d] = dateEl.value.split('-').map(Number);
    const base = new Date(y, m - 1, d);
    const monday = new Date(base); monday.setDate(base.getDate() - ((base.getDay() + 6) % 7));
    const dateOf = dd => { const x = new Date(monday); x.setDate(monday.getDate() + dd - 1); return x; };
    const srcDate = dateOf(swapSource.day); const tgtDate = dateOf(day); tgtDate.setDate(tgtDate.getDate() + swapWeekOffset * 7);
    const cls = swapSource.cls.split(/[\s/]+/).filter(Boolean)[0];
    const lesson = classLessonAt(cls, day, period);
    if (!lesson) return;
    const warnings = [];
    const tRow = scheduleData.find(r => r.teachername === teacher);
    if (tRow && (tRow[`s${day}${period}`] || '').trim() && !(day === swapSource.day && period === swapSource.period))
        warnings.push(`⚠ ${teacher} 在目標節次已有課：${tRow[`s${day}${period}`]}／${tRow[`c${day}${period}`]}`);
    const oRow = scheduleData.find(r => r.teachername === lesson.teacher);
    if (oRow && (oRow[`s${swapSource.day}${swapSource.period}`] || '').trim() &&
        (oRow[`c${swapSource.day}${swapSource.period}`] || '').trim() !== cls)
        warnings.push(`⚠ ${lesson.teacher} 在原節次已有其他課：${oRow[`s${swapSource.day}${swapSource.period}`]}／${oRow[`c${swapSource.day}${swapSource.period}`]}`);
    const msg = `調課對調確認\n\n` +
        `原課程：${srcDate.getMonth()+1}/${srcDate.getDate()}（星期${'一二三四五'[swapSource.day-1]}）第${swapSource.period}節 ${cls} ${swapSource.subj}（${teacher}）\n` +
        `對調課程：${tgtDate.getMonth()+1}/${tgtDate.getDate()}（星期${'一二三四五'[day-1]}）第${period}節 ${cls} ${lesson.subject}（${lesson.teacher}）\n\n` +
        `對調後：${teacher} 改上 ${tgtDate.getMonth()+1}/${tgtDate.getDate()} 第${period}節 ${swapSource.subj}；${lesson.teacher} 改上 ${srcDate.getMonth()+1}/${srcDate.getDate()} 第${swapSource.period}節 ${lesson.subject}。` +
        (warnings.length ? `\n\n${warnings.join('\n')}` : '') +
        `\n\n確定加入暫存？`;
    if (!confirm(msg)) return;
    const leaveType = (document.getElementById('leaveTypeInput')?.value || '').trim();
    const actingTutor = (document.getElementById('leaveActingTutorInput')?.value || '').trim();
    const cm = cls.match(/^(\d)(\d{2})$/);
    const rec = {
        leaveTeacher: teacher, month: srcDate.getMonth() + 1, day: srcDate.getDate(),
        weekday: '一二三四五'[swapSource.day - 1],
        grade: cm ? cm[1] : cls, classNum: cm ? String(Number(cm[2])) : '',
        period: swapSource.period, subject: swapSource.subj,
        action: '調課', leaveType, fee: '',
        subMonth: tgtDate.getMonth() + 1, subDay: tgtDate.getDate(),
        subWeekday: '一二三四五'[day - 1], subPeriod: period === 'n' ? '午休' : Number(period), subSubject: lesson.subject,
        subTeacher: lesson.teacher,
        tutor: homeroomData[cls] || '', actingTutor, printed: 0
    };
    const idx = leaveStaging.findIndex(r => r.leaveTeacher === rec.leaveTeacher && r.month === rec.month &&
        r.day === rec.day && String(r.period) === String(rec.period));
    if (idx >= 0) leaveStaging[idx] = rec; else leaveStaging.push(rec); setTimeout(alertStagingConflicts, 50);
    swapSource = null; swapWeekOffset = 0;
    saveLeaveStaging(); renderLeaveStaging(); renderLeaveSuggestion();
}

function renderLeaveSuggestion() {
    const dateEl = document.getElementById('leaveDate');
    const weekdayEl = document.getElementById('leaveWeekday');
    const titleEl = document.getElementById('leaveDayTitle');
    const resultEl = document.getElementById('leaveResult');
    if (!dateEl || !resultEl) return;
    if (!dateEl.value) { initLeavePanel(); return; }

    const [y, m, d] = dateEl.value.split('-').map(Number);
    const date = new Date(y, m - 1, d);
    const dow = date.getDay(); // 0=週日, 1=週一 ... 6=週六
    const weekdayText = '星期' + '日一二三四五六'[dow];
    if (weekdayEl) weekdayEl.textContent = weekdayText;

    const teacher = document.getElementById('leaveTeacherSelect')?.value || '';
    if (titleEl) {
        const ownClass = Object.keys(homeroomData).find(c => homeroomData[c] === teacher);
        titleEl.textContent = `${weekdayText}（${y}年${m}月${d}日）` +
            (teacher ? `　${teacher} 日課表與排代建議` : '') +
            (ownClass ? `　⚠ ${teacher} 是 ${ownClass} 導師，請填代導` : '');
    }

    if (dow === 0 || dow === 6) {
        resultEl.innerHTML = '<p class="no-teacher-msg">週末無課表，請選擇週一至週五的請假日期。</p>';
        return;
    }
    if (!teacher) {
        resultEl.innerHTML = '<p class="no-teacher-msg">請先選擇科目與請假教師。</p>';
        return;
    }
    const row = scheduleData.find(r => r.teachername === teacher);
    if (!row) {
        resultEl.innerHTML = '<p class="no-teacher-msg">查無此教師課表。</p>';
        return;
    }

    const actionNow = (document.getElementById('leaveActionInput')?.value || '').trim();
    if (actionNow === '調課') { renderSwapPanel(row, teacher, date); return; }
    swapSource = null;
    const day = dow;
    const periods = [...(row[`s${day}0`] ? [0] : []), 1, 2, 3, 4, ...(row[`s${day}n`] ? ['n'] : []), 5, 6, 7, 8];
    const times = (typeof CONFIG !== 'undefined' && CONFIG.PERIOD_TIMES) || {};

    const tagBtn = (t, cls, badge, period, subj, clsName) => {
        const staged = leaveStaging.some(r => r.leaveTeacher === teacher && r.month === m && r.day === d &&
            periodEq(r.period, period) && r.subTeacher === t);
        return `<button class="btn btn-teacher-tag ${cls}${staged ? ' leave-tag-staged' : ''}" title="點選排代（暫存）" onclick="stageLeaveRecord(${period},'${escJsParam(subj)}','${escJsParam(clsName)}','${escJsParam(t)}')">${staged ? '✓ ' : ''}${escText(t)}${badge ? ` <span class="teacher-subj-badge">(${escText(badge)})</span>` : ''}</button>`;
    };

    let html = `<table class="schedule-table leave-table">
        <thead><tr>
            <th class="th-period">節次</th>
            <th>教師日課表</th>
            <th>同科教師</th>
            <th>其他教師</th>
        </tr></thead><tbody>`;

    periods.forEach(period => {
        const subj = (row[`s${day}${period}`] || '').trim();
        const cls = (row[`c${day}${period}`] || '').trim();
        const t = times[period];
        const periodCell = `<span class="period-num">${period === 0 ? '早修' : period === 'n' ? '午休' : '第' + period + '節'}</span>` +
            (t ? `<span class="period-time">${escText(t.start)}-${escText(t.end)}</span>` : '');

        if (!subj) {
            html += `<tr class="leave-free-row"><td class="td-period">${periodCell}</td>
                <td class="leave-none">無課</td><td class="leave-none">—</td><td class="leave-none">—</td></tr>`;
            return;
        }

        // 科目或班級可能有多個（以 / 分隔），空堂名單取聯集
        const primarySet = new Set();
        const otherMap = new Map();
        subj.split('/').forEach(s1 => {
            cls.split(/[\s/]+/).filter(Boolean).forEach(c1 => {
                const r = getAvailableTeachers(s1, day, period, c1);
                r.primaryTeachers.forEach(x => primarySet.add(x));
                r.otherTeachersMap.forEach((subjs, x) => {
                    if (!otherMap.has(x)) otherMap.set(x, new Set());
                    subjs.forEach(x2 => otherMap.get(x).add(x2));
                });
            });
            if (!cls) {
                getAvailableTeachers(s1, day, period, '').primaryTeachers.forEach(x => primarySet.add(x));
            }
        });
        primarySet.delete(teacher);
        otherMap.delete(teacher);
        primarySet.forEach(x => otherMap.delete(x));

        const primaryHtml = primarySet.size
            ? `<div class="leave-tags">${[...primarySet].sort().map(x => tagBtn(x, 'btn-primary-subject', '', period, subj, cls)).join('')}</div>`
            : '<span class="leave-none">無同科空堂教師</span>';
        const otherHtml = otherMap.size
            ? `<div class="leave-tags">${sortOtherTeacherEntries(otherMap)
                .map(([x]) => tagBtn(x, 'btn-other-subject', '', period, subj, cls)).join('')}</div>`
            : `<div class="leave-tags">${tagBtn('空白教師', 'btn-other-subject', '點選後至暫存區改名', period, subj, cls)}</div>`;

        html += `<tr><td class="td-period">${periodCell}</td>
            <td><div class="cell-subject">${escText(subj)}</div>${cls ? `<div class="leave-class">${escText(cls)}</div>` : ''}</td>
            <td class="leave-suggest">${primaryHtml}</td>
            <td class="leave-suggest">${otherHtml}</td></tr>`;
    });

    html += '</tbody></table>';
    resultEl.innerHTML = html;
}


/* ── 請假排代暫存區（預覽版：尚未連結資料庫/寄信/列印） ── */
const LEAVE_TYPES = ['公假','事假','病假','生理假','長病假','婚假','喪假','產/陪產假','身心調適假','段考停課','考試-音樂班專長課停練','兼課教師事假','事病補休假'];
let leaveStaging = [];
try { leaveStaging = JSON.parse(localStorage.getItem('leaveStaging') || '[]'); } catch (e) { leaveStaging = []; }

function saveLeaveStaging() {
    try { localStorage.setItem('leaveStaging', JSON.stringify(leaveStaging)); } catch (e) {}
}
function leaveFeeByRule(action, leaveType, period) {
    if (action === '調課') return '';
    if (String(period) === '8') return '公費';
    if (!leaveType) return '';
    return ['事假','病假','事病補休假','生理假'].includes(leaveType) ? '自費' : '公費';
}
function onLeaveOptionChange() { renderLeaveSuggestion(); }
function setLeaveAction(v) {
    const el = document.getElementById('leaveActionInput');
    if (el) el.value = v;
    syncLeaveActionButtons();
    renderLeaveSuggestion();
}
function syncLeaveActionButtons() {
    const v = (document.getElementById('leaveActionInput')?.value || '').trim() || '代課';
    document.getElementById('leaveActionSub')?.classList.toggle('active', v !== '調課');
    document.getElementById('leaveActionSwap')?.classList.toggle('active', v === '調課');
}

function stageLeaveRecord(period, subj, clsName, subTeacher) {
    const dateEl = document.getElementById('leaveDate');
    const teacher = document.getElementById('leaveTeacherSelect')?.value || '';
    if (!dateEl.value || !teacher) return;
    const [y, m, d] = dateEl.value.split('-').map(Number);
    const weekday = '日一二三四五六'[new Date(y, m - 1, d).getDay()];
    const action = (document.getElementById('leaveActionInput')?.value || '').trim() || '代課';
    const leaveType = (document.getElementById('leaveTypeInput')?.value || '').trim();
    const feeInput = (document.getElementById('leaveFeeInput')?.value || '').trim();
    const firstCls = (clsName || '').split(/[\s/]+/).filter(Boolean)[0] || '';
    const cm = firstCls.match(/^(\d)(\d{2})$/);
    const grade = cm ? cm[1] : firstCls;
    const classNum = cm ? String(Number(cm[2])) : '';
    const rec = {
        leaveTeacher: teacher, month: m, day: d, weekday, grade, classNum,
        period, subject: (subj || '').split('/')[0].trim(), action, leaveType,
        fee: action === '調課' ? '' : (feeInput || leaveFeeByRule(action, leaveType, period)),
        subMonth: m, subDay: d, subWeekday: weekday, subPeriod: period,
        subSubject: (subj || '').split('/')[0].trim(), subTeacher,
        tutor: homeroomData[firstCls] || '',
        actingTutor: (document.getElementById('leaveActingTutorInput')?.value || '').trim()
    };
    const idx = leaveStaging.findIndex(r => r.leaveTeacher === teacher && r.month === m && r.day === d && periodEq(r.period, period));
    if (idx >= 0 && leaveStaging[idx].subTeacher === subTeacher) {
        leaveStaging.splice(idx, 1); // 再點同一位 = 取消該節暫存
    } else if (idx >= 0) {
        leaveStaging[idx] = rec; // 同一節換代課教師
    } else {
        leaveStaging.push(rec);
    }
    saveLeaveStaging(); renderLeaveStaging(); renderLeaveSuggestion();
    setTimeout(alertStagingConflicts, 50);
}

function findStagingConflicts() {
    const slots = [];
    leaveStaging.forEach((r, i) => {
        if (r.subTeacher) slots.push({ i, teacher: r.subTeacher, month: r.month, day: r.day, period: r.period });
        if (r.action === '調課' && r.subMonth) slots.push({ i, teacher: r.leaveTeacher, month: r.subMonth, day: r.subDay, period: r.subPeriod });
    });
    const conflicts = [];
    slots.forEach((a, x) => slots.forEach((b, y) => {
        if (y > x && a.i !== b.i && a.teacher === b.teacher && a.month === b.month && a.day === b.day && periodEq(a.period, b.period))
            conflicts.push(a);
    }));
    return conflicts;
}
function alertStagingConflicts() {
    const c = findStagingConflicts();
    if (c.length) alert('⚠ 同節重複警示：\n' + [...new Set(c.map(x => `${x.teacher} ${x.month}/${x.day} 第${x.period}節 重複排課`))].join('\n') + '\n\n請修正後再寫入。');
    return c.length > 0;
}
function updateStagingField(i, field, value) {
    if (!leaveStaging[i]) return;
    leaveStaging[i][field] = value;
    if (field === 'action' && value === '調課') leaveStaging[i].fee = '';
    saveLeaveStaging(); renderLeaveStaging();
    if (field === 'subTeacher') alertStagingConflicts();
}
function removeStagingRecord(i) {
    leaveStaging.splice(i, 1);
    saveLeaveStaging(); renderLeaveStaging(); renderLeaveSuggestion();
}
function addNewLeaveRecord() {
    ['leaveSubjectSelect','leaveTeacherSelect','leaveTypeInput','leaveActionInput','leaveFeeInput','leaveActingTutorInput']
        .forEach(id => { const el = document.getElementById(id); if (el) el.value = ''; });
    const dl = document.getElementById('leaveTeacherOptions');
    if (dl) dl.innerHTML = '';
    renderLeaveSuggestion();
    const actEl=document.getElementById('leaveActionInput'); if(actEl) actEl.value='代課'; syncLeaveActionButtons();
    document.getElementById('leaveSubjectSelect')?.focus();
}
async function finishLeaveArrangement(doPrint) {
    if (alertStagingConflicts()) return;
    if (!leaveStaging.length) { alert('暫存區目前沒有紀錄，請先點選代課教師。'); return; }
    const lines = leaveStaging.map(r =>
        `${r.month}/${r.day}(${r.weekday}) 第${r.period}節 ${r.grade}年${r.classNum}班 ${r.subject}：${r.leaveTeacher} → ${r.subTeacher}（${r.action}${r.leaveType ? '／' + r.leaveType : ''}${r.fee ? '／' + r.fee : ''}，導師 ${r.tutor || '未對應'}${r.actingTutor ? '，代導 ' + r.actingTutor : ''}${r.printed ? '，已列印' : ''}）`);
    if (!CONFIG.LEAVE_API_URL) {
        alert('【預覽版】後端尚未連結。\n\n共 ' + leaveStaging.length + ' 筆：\n' + lines.join('\n'));
        return;
    }
    if (!confirm((doPrint ? '一鍵列印＋寫入寄信將依序：列印 → 寫入調代課資料庫 → 寄 MAIL 通知。' : '寫入寄信將依序：寫入調代課資料庫 → 寄 MAIL 通知（不列印）。') + '\n\n共 ' +
        leaveStaging.length + ' 筆：\n' + lines.join('\n') + '\n\n確定執行？')) return;
    const code = sessionStorage.getItem('leaveOfficerCode') || '';
    if (!code) { alert('請先登入請假排代模組。'); openLeaveAuth(); return; }
    if (doPrint) { // 一鍵：先列印，T欄帶 1 寫入
        const area = document.getElementById('leavePrintArea');
        const subRecs = leaveStaging.filter(r => r.action !== '調課');
        area.innerHTML = buildLeavePrintHtml(subRecs) + buildSubPrintHtml(subRecs) + buildSwapCombinedHtml(leaveStaging);
        leaveStaging.forEach(r => { r.printed = 1; });
        saveLeaveStaging(); renderLeaveStaging();
        document.body.classList.add('printing-leave');
        window.print();
        setTimeout(() => document.body.classList.remove('printing-leave'), 500);
    }
    try {
        const editRecs = leaveStaging.filter(r => r.editRow);
        const newRecs = leaveStaging.filter(r => !r.editRow);
        let result = { success: true, message: '' };
        if (editRecs.length) {
            result = await leaveApiPost({ action: 'updateRecords', records: editRecs, sendMail: true });
            if (!result.success) { alert('❌ ' + result.message + '\n\n暫存紀錄保留，可修正後再按一次。'); return; }
        }
        if (newRecs.length) {
            const resp = await fetch(CONFIG.LEAVE_API_URL, {
                method: 'POST',
                headers: { 'Content-Type': 'text/plain;charset=utf-8' },
                body: JSON.stringify({ code, sendMail: true, records: newRecs })
            });
            const r2 = await resp.json();
            if (!r2.success) { alert('❌ ' + r2.message + '\n\n暫存紀錄保留，可修正後再按一次。'); return; }
            result.message = (result.message ? result.message + '\n' : '') + r2.message;
        }
        if (result.success) {
            leaveStaging = [];
            saveLeaveStaging(); renderLeaveStaging(); renderLeaveSuggestion();
            alert('✅ ' + result.message);
        } else {
            alert('❌ ' + result.message + '\n\n暫存紀錄保留，可修正後再按一次。');
        }
    } catch (err) {
        alert('❌ 連線失敗：' + err.message + '\n\n暫存紀錄保留，請確認網路後再試。');
    }
}

/* ── 已排代查詢／編輯（2026-12-29 取代退單重排） ── */
let reassignRecords = [];
async function leaveApiPost(payload) {
    const code = sessionStorage.getItem('leaveOfficerCode') || '';
    if (!code) throw new Error('請先登入請假排代模組');
    const resp = await fetch(CONFIG.LEAVE_API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ code, ...payload })
    });
    const result = await resp.json();
    return result;
}
async function queryAssignedRecords() {
    const dateVal = document.getElementById('reassignDate').value;
    const teacher = document.getElementById('reassignTeacher').value.trim();
    const body = document.getElementById('reassignBody');
    document.getElementById('reassignSuggest').innerHTML = '';
    if (!dateVal && !teacher) { alert('請至少選日期或填代課教師。'); return; }
    const d = dateVal ? new Date(dateVal + 'T00:00:00') : null;
    body.innerHTML = '<p class="leave-none">查詢中…</p>';
    try {
        const result = await leaveApiPost({ action: 'query',
            month: d ? d.getMonth() + 1 : 0, day: d ? d.getDate() : 0, leaveTeacher: teacher });
        if (!result.success) { body.innerHTML = `<p class="leave-none">❌ ${escText(result.message)}</p>`; return; }
        reassignRecords = result.results;
        if (!reassignRecords.length) { body.innerHTML = '<p class="leave-none">查無已排代紀錄。</p>'; return; }
        body.innerHTML = `<table class="leave-stage-table"><thead><tr>
            <th>日期</th><th>節次</th><th>班級</th><th>科目</th><th>請假教師</th><th>代/調</th><th>假別</th><th>代課教師</th><th>導師</th><th>列印</th><th>異動紀錄</th><th></th>
            </tr></thead><tbody>` + reassignRecords.map((r, i) => `<tr>
            <td>${r.month}/${r.day}(${escText(r.weekday)})</td><td>第${r.period}節</td>
            <td>${r.grade}年${r.classNum}班</td><td>${escText(r.subject)}</td>
            <td>${escText(r.leaveTeacher)}</td><td>${escText(r.action)}</td><td>${escText(r.leaveType)}</td>
            <td><strong>${escText(r.subTeacher)}</strong></td><td>${escText(r.tutor)}</td>
            <td>${r.printed ? '<span class="leave-printed">✓ 已列印</span>' : '<span class="leave-none">未列印</span>'}</td>
            <td>${escText(r.changeLog || '')}</td>
            <td><button class="btn btn-secondary btn-sm" onclick="editAssignedRecord(${i})">✏️ 編輯</button></td></tr>`).join('') +
            '</tbody></table>';
    } catch (err) { body.innerHTML = `<p class="leave-none">❌ ${escText(err.message)}</p>`; }
}

function editAssignedRecord(i) {
    const r = reassignRecords[i];
    if (leaveStaging.some(x => x.editRow === r.row)) { alert('這筆已在暫存區編輯中。'); return; }
    leaveStaging.push({ ...r, editRow: r.row, printed: 0 });
    saveLeaveStaging(); renderLeaveStaging();
    document.querySelector('.leave-staging')?.scrollIntoView({ behavior: 'smooth' });
    alert('已載入暫存區編輯，修改後列印，再按「作業完成 寫入寄信」更新原紀錄。');
}

function startReassign(i) {
    const r = reassignRecords[i];
    const dayIdx = '一二三四五'.indexOf(r.weekday);
    const avail = getAvailableTeachers(r.subject, dayIdx, Number(r.period), `${r.grade}${String(r.classNum).padStart(2, '0')}`);
    const tag = (name, cls) => name === r.subTeacher ? '' :
        `<button class="teacher-tag ${cls}" onclick="confirmReassign(${i},'${name}')">${name}</button>`;
    const primary = avail.primaryTeachers.filter(n => n !== r.leaveTeacher && n !== r.subTeacher);
    const others = sortOtherTeacherEntries(avail.otherTeachersMap)
        .filter(([n]) => n !== r.leaveTeacher && n !== r.subTeacher);
    document.getElementById('reassignSuggest').innerHTML = `
        <div class="leave-day-title">${r.month}/${r.day}(${escText(r.weekday)}) 第${r.period}節 ${r.grade}年${r.classNum}班 ${escText(r.subject)}：原代課 ${escText(r.subTeacher)} 退單，請點選新代課教師</div>
        <div class="reassign-cols">
          <div><div class="reassign-col-title">同科教師</div><div class="leave-tags">${primary.map(n => tag(n, 'tag-primary')).join('') || '<span class="leave-none">無</span>'}</div></div>
          <div><div class="reassign-col-title">其他教師</div><div class="leave-tags">${others.map(([n]) => tag(n, 'tag-other')).join('') || '<span class="leave-none">無</span>'}</div></div>
          <div><div class="reassign-col-title">手動輸入</div>
            <input type="text" id="reassignManual" class="form-control" placeholder="臨時教師姓名" list="leaveAllTeachersOptions">
            <button class="btn btn-secondary btn-sm" onclick="confirmReassign(${i},document.getElementById('reassignManual').value.trim())">確定</button>
            <button class="btn btn-secondary btn-sm" style="margin-top:8px" onclick="confirmReassign(${i},'')">無人代課（空白）</button></div>
        </div>`;
}
async function confirmReassign(i, newSub) {
    const r = reassignRecords[i];
    if (!confirm(`退單重排確認：\n${r.month}/${r.day}(${r.weekday}) 第${r.period}節 ${r.grade}年${r.classNum}班 ${r.subject}\n原代課 ${r.subTeacher} → 新代課 ${newSub || '（空白，無人代課）'}\n\n將列印新排代單${newSub ? '與代課單' : ''}、更新資料庫、寄取消/異動通知。確定執行？`)) return;
    const rec = { leaveTeacher: r.leaveTeacher, month: Number(r.month), day: Number(r.day), weekday: r.weekday,
        grade: String(r.grade), classNum: String(r.classNum), period: Number(r.period), subject: r.subject,
        action: r.action, leaveType: r.leaveType, fee: r.fee, subTeacher: newSub, tutor: r.tutor,
        actingTutor: r.actingTutor || '', printed: 1 };
    const area = document.getElementById('leavePrintArea');
    area.innerHTML = buildLeavePrintHtml([rec]) + (newSub ? buildSubPrintHtml([rec]) : '');
    document.body.classList.add('printing-leave');
    window.print();
    setTimeout(() => document.body.classList.remove('printing-leave'), 500);
    try {
        const result = await leaveApiPost({ action: 'reassign', row: r.row, newSubTeacher: newSub, printed: 1, sendMail: true });
        alert((result.success ? '✅ ' : '❌ ') + result.message);
        if (result.success) queryAssignedRecords();
    } catch (err) { alert('❌ 連線失敗：' + err.message); }
}

function renderLeaveStaging() {
    const title = document.getElementById('leaveStagingTitle');
    const body = document.getElementById('leaveStagingBody');
    if (!body) return;
    if (title) title.textContent = `暫存排代紀錄（${leaveStaging.length} 筆）`;
    if (!leaveStaging.length) {
        body.innerHTML = '<p class="leave-none" style="margin:8px 0;">尚未暫存：選好請假教師與假別後，點同科／其他教師標籤即加入一筆。</p>';
        return;
    }
    const inp = (i, f, v, w, list) => `<input class="leave-stage-input" style="width:${w}px"${list ? ` list="${list}"` : ''} value="${escText(String(v ?? ''))}" onchange="updateStagingField(${i},'${f}',this.value)">`;
    let html = `<table class="schedule-table leave-stage-table"><thead><tr>
        <th>請假教師</th><th>日期</th><th>節次</th><th>班級</th><th>科目</th><th>代/調</th><th>假別</th><th>代課費</th><th>代課教師</th><th>導師</th><th>代導</th><th>列印</th><th></th>
        </tr></thead><tbody>`;
    leaveStaging.forEach((r, i) => {
        const conflict = leaveStaging.some((x, j) => j !== i && x.subTeacher === r.subTeacher &&
            x.month === r.month && x.day === r.day && String(x.period) === String(r.period));
        html += `<tr${conflict ? ' class="leave-stage-conflict"' : r.editRow ? ' style="background:#f5f3ff"' : ''}>
            <td>${escText(r.leaveTeacher)}${r.editRow ? '<br><span style="background:#7c3aed;color:#fff;border-radius:999px;padding:1px 8px;font-size:.8rem;font-weight:700">✏️ 編輯中</span>' : ''}</td>
            <td>${r.month}/${r.day}(${escText(r.weekday)})</td>
            <td>第${escText(String(r.period))}節</td>
            <td>${escText(r.grade)}年${escText(r.classNum)}班</td>
            <td>${inp(i,'subject',r.subject,84)}</td>
            <td>${inp(i,'action',r.action,52)}${r.action==='調課'&&r.subMonth?`<div class="leave-conflict-note" style="color:#0369a1">↔ ${r.subMonth}/${r.subDay}(${escText(r.subWeekday)})第${r.subPeriod}節 ${escText(r.subSubject||'')}</div>`:''}</td>
            <td>${inp(i,'leaveType',r.leaveType,84)}</td>
            <td>${inp(i,'fee',r.fee,52)}</td>
            <td>${inp(i,'subTeacher',r.subTeacher,84,'leaveAllTeachersOptions')}${conflict ? '<div class="leave-conflict-note">⚠ 同節重複</div>' : ''}</td>
            <td>${inp(i,'tutor',r.tutor,84,'leaveAllTeachersOptions')}</td>
            <td>${inp(i,'actingTutor',r.actingTutor || '',84,'leaveAllTeachersOptions')}</td>
            <td>${r.printed ? '<span class="leave-printed">✓ 已列印</span>' : '<span class="leave-none">未列印</span>'}</td>
            <td><button class="btn btn-teacher-tag leave-stage-del" onclick="removeStagingRecord(${i})">✕</button></td></tr>`;
    });
    body.innerHTML = html + '</tbody></table>';
}


/* ── 代課單列印（依 115.12.docx 格式：一位請假教師一張、跨週拆張） ── */
function periodEq(a,b){ const n=v=>String(v)==='午休'?'n':String(v); return n(a)===n(b); }
function printRecYear(month){ const now=new Date(); let y=now.getFullYear();
  if (month < now.getMonth()+1 - 6) y++; else if (month > now.getMonth()+1 + 6) y--; return y; }
function buildLeavePrintHtml(records) {
    const CN = { '7': '七', '8': '八', '9': '九' };
    const times = { 0: '07:30/08:10', 1: '08:20/09:05', 2: '09:15/10:00', 3: '10:10/10:55',
        4: '11:05/11:50', 5: '13:10/13:55', 6: '14:05/14:50', 7: '15:05/15:50', 8: '16:00/16:45' };
    const names = { 0: '早修', 1: '第1節', 2: '第2節', 3: '第3節', 4: '第4節',
        5: '第5節', 6: '第6節', 7: '第7節', 8: '第8節', n: '午休' };
    const year = new Date().getFullYear();
    const recDate = r => new Date(printRecYear(r.month), r.month - 1, r.day);
    const mondayOf = dt => { const d = new Date(dt); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d; };
    const groups = new Map();
    records.forEach(r => {
        const key = r.leaveTeacher + '|' + mondayOf(recDate(r)).toDateString();
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(r);
    });
    let html = '';
    groups.forEach(list => {
        const teacher = list[0].leaveTeacher;
        const leaveType = (list.find(r => r.leaveType) || {}).leaveType || '';
        const acting = (list.find(r => r.actingTutor) || {}).actingTutor || '';
        const dates = list.map(recDate).sort((a, b) => a - b);
        const first = dates[0], last = dates[dates.length - 1];
        const roc = first.getFullYear() - 1911;
        const sem = (first.getMonth() + 1 >= 8 || first.getMonth() + 1 === 1) ? '第一學期' : '第二學期';
        const schoolYear = (first.getMonth() + 1 >= 8) ? roc : roc - 1;
        const monday = mondayOf(first);
        const dateHead = [0,1,2,3,4].map(i => {
            const d = new Date(monday); d.setDate(d.getDate() + i);
            return `${d.getMonth() + 1}/${d.getDate()}`;
        });
        const cell = (dow, period) => {
            const r = list.find(x => '一二三四五'[dow] === x.weekday && periodEq(x.period, period));
            if (!r) return '';
            const cls = `${CN[r.grade] || r.grade}年${r.classNum}班`;
            return `<div class="lp-subj">${escText(r.subject)}${fundingMark(teacher, r.weekday, r.period)}</div><div>${escText(cls)}</div><div>${escText(r.subTeacher)}</div>`;
        };
        const rowHtml = period => `<tr${period===0||period==='n'?' class="lp-shade"':''}><td class="lp-period">${names[period]}</td>` +
            [0,1,2,3,4].map(dow => `<td class="lp-cell">${cell(dow, period)}</td>`).join('') + '</tr>';
        html += `<div class="leave-print-sheet lp-leave-page"><div class="lp-leave-half">
            <div class="lp-title">嘉義縣立民雄國民中學 ${schoolYear} 學年度${sem}排代單</div>
            <div class="lp-teacher">教師：${escText(teacher)}　${escText(leaveType)}—(自 ${first.getMonth() + 1} 月 ${first.getDate()} 日至 ${last.getMonth() + 1} 月 ${last.getDate()} 日止)</div>
            <table class="lp-table"><thead>
            <tr><th class="lp-corner">日期</th>${dateHead.map(d => `<th>${d}</th>`).join('')}</tr>
            <tr><th class="lp-corner">星期</th>${['一','二','三','四','五'].map(d => `<th>${d}</th>`).join('')}</tr></thead><tbody>
            ${[0,1,2,3,4].map(rowHtml).join('')}
            ${rowHtml('n')}
            ${[5,6,7,8].map(rowHtml).join('')}
            </tbody></table>
            ${acting ? `<div class="lp-acting">代導：${escText(acting)}</div>` : ''}
            <div class="lp-note">排代備註：若有不便之處，請回報教學組，謝謝。</div>
        </div></div>`;
    });
    return html;
}

/* 代課單（代課老師版，依 115.1.docx：一位代課老師一張） */
function buildSubPrintHtml(records) {
    const CN = { '7': '七', '8': '八', '9': '九' };
    const times = { 0: '', 1: '8:20/9:05', 2: '9:15/10:00', 3: '10:10/10:55',
        4: '11:05/11:50', 5: '13:10/13:55', 6: '14:05/14:50', 7: '15:05/15:50', 8: '16:00/16:45' };
    const names = { 0: '早修', 1: '第1節', 2: '第2節', 3: '第3節', 4: '第4節',
        5: '第5節', 6: '第6節', 7: '第7節', 8: '第8節', n: '午休' };
    const year = new Date().getFullYear();
    const recDate = r => new Date(printRecYear(r.month), r.month - 1, r.day);
    const mondayOf = dt => { const d = new Date(dt); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d; };
    const groups = new Map();
    records.forEach(r => {
        const key = r.subTeacher + '|' + r.leaveTeacher + '|' + mondayOf(recDate(r)).toDateString();
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(r);
    });
    let html = '';
    groups.forEach(list => {
        const sub = list[0].subTeacher, leave = list[0].leaveTeacher;
        const leaveType = (list.find(r => r.leaveType) || {}).leaveType || '';
        const action = (list.find(r => r.action) || {}).action || '代課';
        const dates = list.map(recDate).sort((a, b) => a - b);
        const first = dates[0], last = dates[dates.length - 1];
        const monday = mondayOf(first);
        const dateHead = [0,1,2,3,4].map(i => {
            const d = new Date(monday); d.setDate(d.getDate() + i);
            return list.some(r => recDate(r).toDateString() === d.toDateString())
                ? `${d.getMonth() + 1}/${d.getDate()}` : '';
        });
        const cell = (dow, period) => {
            const r = list.find(x => '一二三四五'[dow] === x.weekday && periodEq(x.period, period));
            if (!r) return '';
            return `<div class="lp-subj">${escText(r.subject)}</div><div><strong>${escText((CN[r.grade] || r.grade) + '年' + r.classNum + '班')}</strong></div>`;
        };
        const rowHtml = period => `<tr${period===0||period==='n'?' class="lp-shade"':''}><td class="lp-period">${names[period]}</td>` +
            [0,1,2,3,4].map(dow => `<td class="lp-cell">${cell(dow, period)}</td>`).join('') + '</tr>';
        const copy = () => `<div class="lp-sub-copy">
            <div class="lp-sub-head">敬請 自${first.getMonth() + 1}月${first.getDate()}日 至${last.getMonth() + 1}月${last.getDate()}日 ${escText(action)}　${escText(leave)} 老師下列課程：</div>
            <div class="lp-title">嘉義縣立民雄國中 ${escText(sub)} 老師　調代課時間表</div>
            <div class="lp-teacher">假別：${escText(leaveType)}　代課費：${escText([...new Set(list.map(r=>r.fee).filter(Boolean))].join('／') || '—')}</div>
            <table class="lp-table"><thead>
            <tr><th>日期</th>${dateHead.map(d => `<th>${d}</th>`).join('')}</tr>
            <tr><th class="lp-corner">星期</th>${['一','二','三','四','五'].map(d => `<th>${d}</th>`).join('')}</tr></thead><tbody>
            ${[0,1,2,3,4].map(rowHtml).join('')}${rowHtml('n')}${[5,6,7,8].map(rowHtml).join('')}
            </tbody></table>
            <div class="lp-note">代課備註：若有不便之處，請回報教學組，謝謝。</div>
        </div>`;
        html += `<div class="leave-print-sheet lp-sub-page"><div class="lp-sub-pair">${copy()}${copy()}</div></div>`;
    });
    return html;
}
function buildSwapPrintHtml(records, raw) {
    const CN = { '7': '七', '8': '八', '9': '九' };
    const times = { 0: '', 1: '8:20/9:05', 2: '9:15/10:00', 3: '10:10/10:55',
        4: '11:05/11:50', 5: '13:10/13:55', 6: '14:05/14:50', 7: '15:05/15:50', 8: '16:00/16:45' };
    const names = { 0: '早修', 1: '第1節', 2: '第2節', 3: '第3節', 4: '第4節',
        5: '第5節', 6: '第6節', 7: '第7節', 8: '第8節', n: '午休' };
    const year = new Date().getFullYear();
    const mondayOf = dt => { const d = new Date(dt); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d; };
    const groups = new Map();
    records.filter(r => r.action === '調課').forEach(r => {
        const key = r.grade + '|' + r.classNum;
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(r);
    });
    let html = '';
    groups.forEach(list => {
        const grade = list[0].grade, classNum = list[0].classNum;
        const allDates = [];
        list.forEach(r => {
            allDates.push(new Date(printRecYear(r.month), r.month - 1, r.day));
            if (r.subMonth) allDates.push(new Date(printRecYear(r.subMonth), r.subMonth - 1, r.subDay));
        });
        allDates.sort((a, b) => a - b);
        const first = allDates[0], last = allDates[allDates.length - 1];
        const monday = mondayOf(first);
        const dateHead = [0,1,2,3,4].map(i => {
            const wd = '一二三四五'[i];
            const r = list.find(x => x.weekday === wd) || list.find(x => x.subWeekday === wd);
            if (!r) return '';
            return r.weekday === wd ? `${r.month}/${r.day}` : `${r.subMonth}/${r.subDay}`;
        });
        const cell = (dow, period) => {
            const wd = '一二三四五'[dow];
            for (const r of list) {
                if (r.weekday === wd && periodEq(r.period, period))
                    return `<div class="lp-subj">${escText(r.subSubject || r.subject)}</div><div><strong>${escText(r.subTeacher)}</strong></div>`;
                if (r.subWeekday === wd && periodEq(r.subPeriod, period))
                    return `<div class="lp-subj">${escText(r.subject)}</div><div><strong>${escText(r.leaveTeacher)}</strong></div>`;
            }
            return '';
        };
        const rowHtml = period => `<tr${period===0||period==='n'?' class="lp-shade"':''}><td class="lp-period">${names[period]}</td>` +
            [0,1,2,3,4].map(dow => `<td class="lp-cell">${cell(dow, period)}</td>`).join('') + '</tr>';
        const copy = () => `<div class="lp-class-copy">
            <div class="lp-class-name">${escText((CN[grade] || grade) + '年 ' + classNum + ' 班')}</div>
            <div class="lp-sub-head">敬請 自${first.getMonth() + 1}月${first.getDate()}日 至${last.getMonth() + 1}月${last.getDate()}日 調課下列課程：</div>
            <div class="lp-title">嘉義縣立民雄國中　調課時間表</div>
            <table class="lp-table"><thead>
            <tr><th>日期</th>${dateHead.map(d => `<th>${d}</th>`).join('')}</tr>
            <tr><th class="lp-corner">星期</th>${['一','二','三','四','五'].map(d => `<th>${d}</th>`).join('')}</tr></thead><tbody>
            ${[0,1,2,3,4].map(rowHtml).join('')}${rowHtml('n')}${[5,6,7,8].map(rowHtml).join('')}
            </tbody></table>
            <div class="lp-note">調課備註：若有不便之處，請回報教學組，謝謝。</div>
        </div>`;
        html += raw ? copy() : `<div class="leave-print-sheet lp-sub-page"><div class="lp-sub-pair">${copy()}${copy()}</div></div>`;
    });
    return html;
}
function buildSwapTeacherPrintHtml(records, who, raw) {
    const CN = { '7': '七', '8': '八', '9': '九' };
    const times = { 0: '', 1: '8:20/9:05', 2: '9:15/10:00', 3: '10:10/10:55',
        4: '11:05/11:50', 5: '13:10/13:55', 6: '14:05/14:50', 7: '15:05/15:50', 8: '16:00/16:45' };
    const names = { 0: '早修', 1: '第1節', 2: '第2節', 3: '第3節', 4: '第4節',
        5: '第5節', 6: '第6節', 7: '第7節', 8: '第8節', n: '午休' };
    const year = new Date().getFullYear();
    const mondayOf = dt => { const d = new Date(dt); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d; };
    // 每位老師一張：請假教師在目標節次上原科目；對方教師在原節次上其科目
    const entries = [];
    records.filter(r => r.action === '調課').forEach(r => {
        const cls = (CN[r.grade] || r.grade) + '年' + r.classNum + '班';
        if (who === 'leave') {
            entries.push({ teacher: r.leaveTeacher, month: r.subMonth, day: r.subDay, weekday: r.subWeekday,
                period: r.subPeriod, subject: r.subject, label: cls });
            entries.push({ teacher: r.leaveTeacher, month: r.month, day: r.day, weekday: r.weekday,
                period: r.period, subject: r.subSubject || r.subject, label: r.subTeacher });
        } else {
            entries.push({ teacher: r.subTeacher, month: r.month, day: r.day, weekday: r.weekday,
                period: r.period, subject: r.subSubject || r.subject, label: cls });
            entries.push({ teacher: r.subTeacher, month: r.subMonth, day: r.subDay, weekday: r.subWeekday,
                period: r.subPeriod, subject: r.subject, label: r.leaveTeacher });
        }
    });
    const groups = new Map();
    entries.forEach(e => {
        const key = e.teacher;
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(e);
    });
    const copies = [];
    groups.forEach(list => {
        const teacher = list[0].teacher;
        const dates = list.map(e => new Date(printRecYear(e.month), e.month - 1, e.day)).sort((a, b) => a - b);
        const first = dates[0], last = dates[dates.length - 1];
        const monday = mondayOf(first);
        const dateHead = [0,1,2,3,4].map(i => {
            const e = list.find(x => x.weekday === '一二三四五'[i]);
            return e ? `${e.month}/${e.day}` : '';
        });
        const cell = (dow, period) => {
            const e = list.find(x => '一二三四五'[dow] === x.weekday && periodEq(x.period, period));
            if (!e) return '';
            return `<div class="lp-subj">${escText(e.subject)}</div><div><strong>${escText(e.label)}</strong></div>`;
        };
        const rowHtml = period => `<tr${period===0||period==='n'?' class="lp-shade"':''}><td class="lp-period">${names[period]}</td>` +
            [0,1,2,3,4].map(dow => `<td class="lp-cell">${cell(dow, period)}</td>`).join('') + '</tr>';
        const copy = () => `<div class="lp-sub-copy">
            <div class="lp-sub-head">敬請 自${first.getMonth() + 1}月${first.getDate()}日 至${last.getMonth() + 1}月${last.getDate()}日 調課下列課程：</div>
            <div class="lp-title">嘉義縣立民雄國中 ${escText(teacher)} 老師　調課時間表</div>
            <table class="lp-table"><thead>
            <tr><th>日期</th>${dateHead.map(d => `<th>${d}</th>`).join('')}</tr>
            <tr><th class="lp-corner">星期</th>${['一','二','三','四','五'].map(d => `<th>${d}</th>`).join('')}</tr></thead><tbody>
            ${[0,1,2,3,4].map(rowHtml).join('')}${rowHtml('n')}${[5,6,7,8].map(rowHtml).join('')}
            </tbody></table>
            <div class="lp-note">調課備註：若有不便之處，請回報教學組，謝謝。</div>
        </div>`;
        if (raw) copies.push({ teacher, html: copy() });
        else if (who === 'leave') copies.push(`<div class="leave-print-sheet lp-leave-page"><div class="lp-leave-half">${copy()}</div></div>`);
        else copies.push(`<div class="leave-print-sheet lp-sub-page"><div class="lp-sub-pair">${copy()}${copy()}</div></div>`);
    });
    return raw ? copies : copies.join('');
}
function buildSwapCombinedHtml(records, page) {
    const leaveCopies = buildSwapTeacherPrintHtml(records, 'leave', true);
    const subCopies = buildSwapTeacherPrintHtml(records, 'sub', true);
    const classHtml = buildSwapPrintHtml(records, true);
    const pageHtml = (l, r) => `<div class="leave-print-sheet lp-sub-page"><div class="lp-sub-pair">${l}${r}</div></div>`;
    let html = '';
    leaveCopies.forEach((lc, i) => {
        if (page !== 'teacher') html += pageHtml(lc.html, classHtml);
        if (page !== 'leave') html += pageHtml(lc.html, (subCopies[i] || subCopies[0] || {}).html || '');
    });
    return html;
}
function printSwapSheets() {
    if (!leaveStaging.some(r => r.action === '調課')) { alert('暫存區目前沒有調課紀錄。'); return; }
    const area = document.getElementById('leavePrintArea');
    area.innerHTML = buildSwapCombinedHtml(leaveStaging, 'teacher');
    leaveStaging.forEach(r => { if (r.action === '調課') r.printed = 1; });
    saveLeaveStaging(); renderLeaveStaging();
    document.body.classList.add('printing-leave');
    window.print();
    setTimeout(() => document.body.classList.remove('printing-leave'), 500);
}
function printLeaveSwapSheets() {
    if (!leaveStaging.some(r => r.action === '調課')) { alert('暫存區目前沒有調課紀錄。'); return; }
    const area = document.getElementById('leavePrintArea');
    area.innerHTML = buildSwapCombinedHtml(leaveStaging, 'leave');
    leaveStaging.forEach(r => { if (r.action === '調課') r.printed = 1; });
    saveLeaveStaging(); renderLeaveStaging();
    document.body.classList.add('printing-leave');
    window.print();
    setTimeout(() => document.body.classList.remove('printing-leave'), 500);
}
function printSubSheets() {
    const recs = leaveStaging.filter(r => r.action !== '調課');
    if (!recs.length) { alert('暫存區目前沒有代課紀錄（調課請從調課列印區列印）。'); return; }
    const area = document.getElementById('leavePrintArea');
    area.innerHTML = buildSubPrintHtml(recs);
    recs.forEach(r => { r.printed = 1; });
    saveLeaveStaging(); renderLeaveStaging();
    document.body.classList.add('printing-leave');
    window.print();
    setTimeout(() => document.body.classList.remove('printing-leave'), 500);
}


function shrinkEmptyPrint(area){
  area.querySelectorAll('.lp-table').forEach(t=>{
    const rows=[...t.querySelectorAll('tr')];
    const ncol=rows[0]?rows[0].children.length:0;
    for(let c=1;c<ncol;c++){
      const has=rows.slice(2).some(r=>r.children[c]&&r.children[c].textContent.trim());
      if(!has) rows.forEach(r=>{ if(r.children[c]) r.children[c].style.width='6%'; });
    }
    rows.slice(2).forEach(r=>{
      if(r.querySelector('.lp-lunch')) return;
      const has=[...r.children].slice(1).some(td=>td.textContent.trim());
      if(!has) [...r.children].forEach(td=>{td.style.height='14px';td.style.padding='0 2px';});
    });
  });
}
function printLeaveSheets() {
    const recs = leaveStaging.filter(r => r.action !== '調課');
    if (!recs.length) { alert('暫存區目前沒有代課紀錄（調課請從調課列印區列印）。'); return; }
    const area = document.getElementById('leavePrintArea');
    area.innerHTML = buildLeavePrintHtml(recs);
    recs.forEach(r => { r.printed = 1; }); // T欄：1=已列印，空白=未列印
    saveLeaveStaging(); renderLeaveStaging();
    document.body.classList.add('printing-leave');
    window.print();
    setTimeout(() => document.body.classList.remove('printing-leave'), 500);
}

function selectModalTeacher(teacherName) { 
    closeSubModal(); 
    displayTeacherSchedule(teacherName); 
} 

function closeSubModal(event) { 
    if (!event || event.target.id === 'subModal' || event.target.classList.contains('modal-close') || event.target.closest('.modal-close')) { 
        const modal = document.getElementById('subModal'); 
        if (modal) { 
            modal.classList.remove('show'); 
            modal.style.display = 'none'; 
        } 
    } 
} 

/* ── 安全轉義工具函式 ─────────────────────────────────────── */ 
function escText(str) { 
    return String(str ?? '')
        .replace(/&/g, "&amp;") 
        .replace(/</g, "&lt;") 
        .replace(/>/g, "&gt;"); 
} 

function escAttr(str) { 
    return escText(str)
        .replace(/"/g, "&quot;") 
        .replace(/'/g, "&#39;"); 
} 

function escJsParam(str) { 
    return (str || '')
        .replace(/\\/g, '\\\\') 
        .replace(/'/g, "\\'") 
        .replace(/"/g, '\\"'); 
} 

/* ═══════════════════════════════════════════════════════════
    列印
═══════════════════════════════════════════════════════════ */ 
function printSchedule() { 
    if (!scheduleTitle || !scheduleTableContainer) return; 
    const title     = scheduleTitle.textContent; 
    const tableHTML = scheduleTableContainer.innerHTML; 
    const semLabel  = document.getElementById('currentSemester')?.textContent || ''; 

    const win = window.open('', '_blank', 'width=1100,height=750'); 
    if (!win) { 
        alert('請允許開啟彈出式視窗以進行列印功能。'); 
        return; 
    } 
    
    win.document.write(`<!DOCTYPE html>
<html lang="zh-TW"><head><meta charset="UTF-8">
<title>${escText(title)}</title>
<style>
  @page { size: A4 landscape; margin: 1cm; }
  body { font-family: 'Noto Sans TC', sans-serif; font-size: 10pt; }
  h2 { text-align:center; margin-bottom:4px; font-size:14pt; }
  p.sem { text-align:center; font-size:9pt; color:#555; margin:0 0 8px; }
  table { width:100%; border-collapse:collapse; }
  th, td { border:1px solid #999; padding:4px 6px; text-align:center; vertical-align:middle; }
  th { background:#e8e8e8; font-weight:600; }
  .td-period { background:#f5f5f5; width:4rem; }
  .period-num { font-weight:600; font-size:9pt; }
  .period-time { font-size:7.5pt; color:#555; }
  .cell-subject { font-weight:500; }
  .cell-link { font-size:8.5pt; color:#444; }
  .td-empty { background:#fafafa; }
  .td-cell.cell-locked { background-color: #fff3f3; }
  .td-cell.cell-locked-p8 { background-color: #f3e8ff; }
  .lock-tag {
      display: inline-block;
      background-color: #e63946;
      color: #ffffff;
      font-size: 0.7rem;
      padding: 1px 4px;
      border-radius: 3px;
      margin-left: 3px;
      font-weight: bold;
  }
  .lock-tag-p8 {
      background-color: #7e22ce;
  }
  tr.tr-break { background-color: #f8f9fa; }
  .td-break-content { text-align: center; color: #666; font-size: 9pt; background-color: #f0f0f0; }
</style>
</head><body>
<h2>${escText(title)}</h2>
<p class="sem">${escText(semLabel)}</p>
${tableHTML}
<script>window.onload=()=>{window.print();window.close();}<\/script>
</body></html>`); 
    win.document.close(); 
} 

/* ═══════════════════════════════════════════════════════════
    初始化與全域事件監聽
═══════════════════════════════════════════════════════════ */ 
document.addEventListener('DOMContentLoaded', () => {
    initDomReferences();
    ensurePatrolAuthUI(); 
    incrementViewCounter(); 

    const schoolName = (typeof CONFIG !== 'undefined' && CONFIG.SCHOOL_NAME) ? CONFIG.SCHOOL_NAME : '民雄國中'; 
    document.title = `${schoolName} 課表查詢`; 

    populateSemesterSelect(); 
    setupGradeSelects(); 
    updateBackBtn(); 
    showView('loginView'); 

    const loginForm = document.getElementById('loginForm'); 
    if (loginForm) { 
        loginForm.addEventListener('submit', async function(e) { 
            e.preventDefault(); 
            const errEl   = document.getElementById('loginError'); 
            const btn     = document.getElementById('loginBtn'); 
            const spinner = document.getElementById('loginSpinner'); 
            const semSelect = document.getElementById('semesterSelect'); 

            if (errEl) errEl.textContent = ''; 

            let semLabel = ''; 
            if (semSelect && semSelect.options && semSelect.options.length > 0) { 
                semLabel = semSelect.value; 
            } else if (typeof CONFIG !== 'undefined' && CONFIG.SEMESTERS) { 
                semLabel = Object.keys(CONFIG.SEMESTERS)[0] || ''; 
            } 

            if (!semLabel) { 
                if (errEl) errEl.textContent = '請先選擇學期或確認 config.js 設定'; 
                return; 
            } 

            if (btn) btn.disabled = true; 
            if (spinner) spinner.classList.add('show'); 

            try { 
                await fetchAndParseCSV(semLabel); 
            } catch (err) { 
                if (errEl) errEl.textContent = '載入失敗，請確認課表檔案是否存在。'; 
            } finally { 
                if (btn) btn.disabled = false; 
                if (spinner) spinner.classList.remove('show'); 
            } 
        }); 
    } 

    const modal = document.getElementById('subModal'); 
    if (modal) { 
        modal.addEventListener('click', closeSubModal); 
    } 
}); 

let currentP8Image = ''; 
function openSemesterP8Image() { 
    if (currentP8Image) openImageWindow(currentP8Image); 
    else alert('這個學期還沒有第八節開班表。'); 
} 
function openImageWindow(imgUrl) { 
    const width = 900; 
    const height = 700; 
    
    const left = (window.screen.width - width) / 2; 
    const top = (window.screen.height - height) / 2; 
    
    window.open( 
        imgUrl, 
        'P8ImageWindow', 
        `width=${width},height=${height},top=${top},left=${left},resizable=yes,scrollbars=yes,status=no,toolbar=no,menubar=no` 
    ); 
}

/* 手機自製下拉選單（iOS datalist 不跳出） */
(function(){
  if(window.matchMedia && !window.matchMedia('(pointer:coarse)').matches) return;
  let box=null, cur=null;
  function close(){ if(box){box.remove();box=null;cur=null;} }
  function open(input){
    close(); cur=input;
    const dl=document.getElementById(input.getAttribute('list')); if(!dl) return;
    const vals=[...dl.options].map(o=>o.value).filter(Boolean);
    const q=input.value.trim();
    const list=vals.filter(v=>!q||v.includes(q)).slice(0,60);
    if(!list.length) return;
    box=document.createElement('div'); box.className='combo-box';
    const r=input.getBoundingClientRect();
    box.style.left=(r.left+window.scrollX)+'px'; box.style.top=(r.bottom+window.scrollY+2)+'px'; box.style.width=r.width+'px';
    list.forEach(v=>{ const d=document.createElement('div'); d.className='combo-item'; d.textContent=v;
      d.addEventListener('mousedown',e=>{e.preventDefault(); input.value=v; close();
        input.dispatchEvent(new Event('input',{bubbles:true})); input.dispatchEvent(new Event('change',{bubbles:true}));});
      box.appendChild(d); });
    document.body.appendChild(box);
  }
  document.addEventListener('focusin',e=>{ if(e.target.matches&&e.target.matches('input[list]')) open(e.target); });
  document.addEventListener('input',e=>{ if(e.target===cur) open(e.target); });
  document.addEventListener('mousedown',e=>{ if(box&&!box.contains(e.target)&&e.target!==cur) close(); });
  if(window.addEventListener) window.addEventListener('scroll',()=>{ if(cur&&box){const r=cur.getBoundingClientRect();box.style.top=(r.bottom+window.scrollY+2)+'px';} },true);
})();

function printAllSheets() {
    if (!leaveStaging.length) { alert('暫存區目前沒有紀錄。'); return; }
    const subRecs = leaveStaging.filter(r => r.action !== '調課');
    const area = document.getElementById('leavePrintArea');
    area.innerHTML = buildLeavePrintHtml(subRecs) + buildSubPrintHtml(subRecs) + buildSwapCombinedHtml(leaveStaging);
    leaveStaging.forEach(r => { r.printed = 1; });
    saveLeaveStaging(); renderLeaveStaging();
    document.body.classList.add('printing-leave');
    window.print();
    setTimeout(() => document.body.classList.remove('printing-leave'), 500);
}

/* 登入視窗關閉：X 或 ESC (2026-12-23) */
function closePatrolAuth(){ const o=document.getElementById('patrolAuthOverlay'); if(o)o.classList.remove('show'); switchTab('class'); }
function closeLeaveAuth(){ const o=document.getElementById('leaveAuthOverlay'); if(o)o.style.display='none'; switchTab('class'); }
document.addEventListener('keydown', e=>{
    if(e.key!=='Escape') return;
    const p=document.getElementById('patrolAuthOverlay');
    const l=document.getElementById('leaveAuthOverlay');
    if(l && l.style.display!=='none' && l.style.display!=='') closeLeaveAuth();
    else if(p && p.classList.contains('show')) closePatrolAuth();
});

/* ══ 月份調代課資料匯出（2026-12-29）══ */
let exportMonthData = null; // {label, header, rows, records}
function initExportMonthOptions() {
    const sel = document.getElementById('exportMonth');
    if (!sel || sel.options.length) return;
    const now = new Date();
    const rocYear = now.getFullYear() - 1911;
    const schoolYear = now.getMonth() + 1 >= 8 ? rocYear : rocYear - 1;
    [9,10,11,12,1,2,3,4,5,6,7,8].forEach(m => {
        const o = document.createElement('option');
        o.value = schoolYear + '-' + m;
        o.textContent = schoolYear + '-' + m;
        if (m === now.getMonth() + 1) o.selected = true;
        sel.appendChild(o);
    });
}
document.addEventListener('DOMContentLoaded', initExportMonthOptions);
async function fetchExportMonth() {
    initExportMonthOptions();
    const label = document.getElementById('exportMonth').value;
    const month = Number(label.split('-')[1]);
    const result = await leaveApiPost({ action: 'exportMonth', month });
    if (!result.success) throw new Error(result.message || '查詢失敗');
    exportMonthData = { label, header: result.header, rows: result.rows, records: result.records };
    return exportMonthData;
}
async function queryExportMonth() {
    const info = document.getElementById('exportMonthInfo');
    info.textContent = '查詢中…';
    try {
        const d = await fetchExportMonth();
        const sub = d.records.filter(r => r.action !== '調課').length;
        const swap = d.records.filter(r => r.action === '調課').length;
        info.innerHTML = `${d.label} 共 <b>${d.records.length}</b> 筆（代課 ${sub} 筆、調課 ${swap} 筆）`;
    } catch (err) { info.textContent = '❌ ' + err.message; }
}
async function ensureExportMonth() {
    const label = document.getElementById('exportMonth').value;
    if (!exportMonthData || exportMonthData.label !== label) await queryExportMonth();
    if (!exportMonthData || !exportMonthData.records.length) { alert('該月份查無調代課資料。'); return null; }
    return exportMonthData;
}
async function exportMonthExcel() {
    try {
        const d = await ensureExportMonth();
        if (!d) return;
        if (!window.XLSX) {
            await new Promise((resolve, reject) => {
                const s = document.createElement('script');
                s.src = 'https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js';
                s.onload = resolve; s.onerror = () => reject(new Error('Excel 元件載入失敗，請確認網路'));
                document.head.appendChild(s);
            });
        }
        const ws = XLSX.utils.aoa_to_sheet([d.header, ...d.rows]);
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, '調代課紀錄');
        XLSX.writeFile(wb, d.label + '調代課資料.xlsx');
    } catch (err) { alert('匯出失敗：' + err.message); }
}
async function exportMonthPdf(who) {
    try {
        const d = await ensureExportMonth();
        if (!d) return;
        const subRecs = d.records.filter(r => r.action !== '調課');
        const swapRecs = d.records.filter(r => r.action === '調課');
        let html = '';
        if (who === 'leave') {
            if (subRecs.length) html += buildLeavePrintHtml(subRecs);
            if (swapRecs.length) html += buildSwapTeacherPrintHtml(swapRecs, 'leave');
        } else {
            if (subRecs.length) html += buildSubPrintHtml(subRecs);
            if (swapRecs.length) html += buildSwapTeacherPrintHtml(swapRecs);
        }
        if (!html) { alert('該月份沒有可匯出的資料。'); return; }
        const area = document.getElementById('leavePrintArea');
        area.innerHTML = html;
        document.body.classList.add('printing-leave');
        window.print();
        setTimeout(() => document.body.classList.remove('printing-leave'), 500);
    } catch (err) { alert('匯出失敗：' + err.message); }
}

/* ══ 兼代課費用計算（2026-12-29，範本試算表方式）══ */
let feeState = { label: '', excluded: new Set(), funding: null, info: null, records: [], preview: null };
const FEE_SHEETS = [
    { key: '課稅及代課費', type: '兼課', rate: 455 },
    { key: '人事費', type: '兼課', rate: 455 },
    { key: '圖推', type: '兼課', rate: 455 },
    { key: '張丁和', type: '兼課', rate: 378 },
    { key: '公假代課費', type: '代課', rate: 455 },
    { key: '偒病假代課費', type: '代課', rate: 455 },
    { key: '代導費', type: '代課', rate: 455 },
    { key: '本土語文直播', type: '兼課', rate: 455, source: '本土語文客語直播' },
    { key: '手語直播', type: '兼課', rate: 455 },
    { key: '原住民語直播', type: '兼課', rate: 455 }
];
async function openFeeCalc() {
    let modal = document.getElementById('feeModal');
    if (!modal) {
        modal = document.createElement('div');
        modal.id = 'feeModal';
        modal.style.cssText = 'position:fixed;inset:0;background:rgba(15,23,42,.55);z-index:9999;overflow:auto;padding:24px;';
        modal.innerHTML = `<div style="max-width:1080px;margin:auto;background:#fff;border-radius:14px;padding:20px">
            <div style="display:flex;align-items:center;gap:14px;flex-wrap:wrap">
              <b style="font-size:1.25rem;color:#075985">兼代課費用計算</b>
              <label style="font-weight:700">費用月份 <select id="feeMonth" class="form-control" style="width:140px;display:inline-block"></select></label>
              <button class="btn btn-secondary" onclick="loadFeeMonth()">載入該月資料</button>
              <span style="margin-left:auto;font-size:1.3rem;cursor:pointer" onclick="document.getElementById('feeModal').style.display='none'">✕</span>
            </div>
            <div id="feeBody" style="margin-top:14px;color:#475569">載入中…</div>
          </div>`;
        document.body.appendChild(modal);
        const sel = modal.querySelector('#feeMonth');
        const now = new Date();
        const roc = now.getFullYear() - 1911;
        const sy = now.getMonth() + 1 >= 8 ? roc : roc - 1;
        [9,10,11,12,1,2,3,4,5,6,7,8].forEach(m => {
            const o = document.createElement('option');
            o.value = sy + '-' + m; o.textContent = sy + '-' + m;
            if (m === now.getMonth() + 1) o.selected = true;
            sel.appendChild(o);
        });
    }
    modal.style.display = 'block';
    await loadFeeMonth();
}
async function loadFeeMonth() {
    const label = document.getElementById('feeMonth').value;
    const body = document.getElementById('feeBody');
    body.textContent = '載入中…';
    try {
        if (!feeState.funding) {
            feeState.funding = await (await fetch('./funding_11501.json')).json();
            feeState.info = await (await fetch('./teacher_info.json')).json();
        }
        const month = Number(label.split('-')[1]);
        const [settings, exported] = await Promise.all([
            leaveApiPost({ action: 'feeGetSettings', label }),
            leaveApiPost({ action: 'exportMonth', month })
        ]);
        if (!settings.success) throw new Error(settings.message);
        if (!exported.success) throw new Error(exported.message);
        feeState.label = label;
        feeState.excluded = new Set(settings.excludedDates || []);
        feeState.records = exported.records;
        feeState.preview = null;
        renderFeeCalendar();
    } catch (err) { body.textContent = '❌ ' + err.message; }
}
function feeMonthDates() {
    const [sy, m] = feeState.label.split('-').map(Number);
    const year = sy + 1911 + (m >= 8 ? 0 : 1);
    const days = new Date(year, m, 0).getDate();
    return { year, month: m, days };
}
function renderFeeCalendar() {
    const { year, month, days } = feeMonthDates();
    const first = new Date(year, month - 1, 1);
    const offset = (first.getDay() + 6) % 7;
    let cells = '<td></td>'.repeat(offset);
    for (let d = 1; d <= days; d++) {
        const off = feeState.excluded.has(d);
        cells += `<td onclick="toggleFeeDate(${d})" style="cursor:pointer;${off ? 'background:#fee2e2;color:#b91c1c;text-decoration:line-through;font-weight:700' : ''}">${d}</td>`;
        if ((offset + d) % 7 === 0 && d < days) cells += '</tr><tr>';
    }
    document.getElementById('feeBody').innerHTML = `
        <p>點選日期設定<b style="color:#b91c1c">不計算兼代課費</b>的日期（放假、段考停課等），再按一次取消。
        已設定：${[...feeState.excluded].sort((a,b)=>a-b).map(d => month + '/' + d).join('、') || '無'}；
        該月調代課紀錄 ${feeState.records.length} 筆。</p>
        <table style="border-collapse:collapse;width:100%;text-align:center">
          <tr>${['一','二','三','四','五','六','日'].map(w => `<th style="border:1px solid #e2e8f0;padding:10px">${w}</th>`).join('')}</tr>
          <tr>${cells}</tr></table>
        <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:14px;margin-top:16px">
          <button class="btn btn-secondary" style="padding:16px;display:block;text-align:center" onclick="saveFeeSettings()">儲存不計費日期</button>
          <button class="btn btn-primary" style="padding:16px;display:block;text-align:center" onclick="calcFeePreview()">計算並預覽</button>
          <button class="btn btn-primary" style="padding:16px;display:block;text-align:center" onclick="exportFeeExcel()">匯出印領清冊 EXCEL</button>
        </div>
        <div id="feePreview" style="margin-top:16px"></div>`;
}
function toggleFeeDate(d) {
    feeState.excluded.has(d) ? feeState.excluded.delete(d) : feeState.excluded.add(d);
    renderFeeCalendar();
}
async function saveFeeSettings() {
    try {
        const r = await leaveApiPost({ action: 'feeSaveSettings', label: feeState.label,
            excludedDates: [...feeState.excluded].sort((a, b) => a - b) });
        alert(r.success ? '不計費日期已儲存。' : '❌ ' + r.message);
    } catch (err) { alert('❌ ' + err.message); }
}
function calcFeePreview() {
    const { year, month, days } = feeMonthDates();
    const weekdayCount = [0,0,0,0,0,0,0];
    for (let d = 1; d <= days; d++) {
        if (feeState.excluded.has(d)) continue;
        weekdayCount[new Date(year, month - 1, d).getDay()]++;
    }
    const info = n => feeState.info[n] || {};
    const sheets = {};
    FEE_SHEETS.forEach(s => { sheets[s.key] = { type: s.type, rows: [] }; });
    // 兼課類：JSON 定位
    FEE_SHEETS.filter(s => s.type === '兼課').forEach(s => {
        const source = s.source || s.key;
        feeState.funding.teachers.forEach(t => {
            if (/兼任教師\((音樂|舞蹈|視覺藝術)\)/.test(t.role || '')) return; // 音樂班/舞蹈班教練走其他經費
            const cells = t.cells.filter(c => c.source === source);
            if (!cells.length) return;
            const monthly = cells.reduce((sum, c) => sum + weekdayCount[c.weekday % 7], 0);
            // 請假扣：該老師該來源節次在當月請假紀錄
            const deductRecs = feeState.records.filter(r => Number(r.period) !== 8 && r.leaveTeacher === t.name &&
                cells.some(c => c.weekday === '一二三四五'.indexOf(r.weekday) + 1 && Number(c.period) === Number(r.period)));
            const deduct = deductRecs.length;
            sheets[s.key].rows.push({ name: t.name, code: info(t.name).code || '',
                title: info(t.name).title || t.role || '', weekly: cells.length,
                monthly, add: 0, deduct, rate: s.rate,
                remark: deductRecs.map(r => `${r.month}/${r.day}請假(-1)`).join('；') });
        });
    });
    // 代課（增）：依被代課那節的經費來源歸表
    const sourceToSheet = {};
    FEE_SHEETS.filter(s => s.type === '兼課').forEach(s => { sourceToSheet[s.source || s.key] = s; });
    feeState.records.filter(r => r.action !== '調課' && r.subTeacher && r.fee !== '自費' && Number(r.period) !== 8).forEach(r => {
        const leave = feeState.funding.teachers.find(t => t.name === r.leaveTeacher);
        if (!leave) return;
        const cell = leave.cells.find(c => c.weekday === '一二三四五'.indexOf(r.weekday) + 1 &&
            Number(c.period) === Number(r.period));
        if (!cell) return;
        const sheetDef = sourceToSheet[cell.source];
        if (!sheetDef) return;
        let row = sheets[sheetDef.key].rows.find(x => x.name === r.subTeacher);
        if (!row) {
            row = { name: r.subTeacher, code: info(r.subTeacher).code || '',
                title: info(r.subTeacher).title || '', weekly: 0, monthly: 0,
                add: 0, deduct: 0, rate: sheetDef.rate };
            sheets[sheetDef.key].rows.push(row);
        }
        row.add = (row.add || 0) + 1;
        const note = `${r.month}/${r.day}代${r.leaveTeacher}1節`;
        row.remark = row.remark ? row.remark + '；' + note : note;
    });
    // 代課類：資料庫紀錄
    const sickTypes = ['病假','長病假','婚假','喪假','產/陪產假','身心調適假','生理假'];
    const agg = (key, filter, nameOf, reasonOf) => {
        const map = new Map();
        feeState.records.filter(filter).forEach(r => {
            const name = nameOf(r);
            if (!name) return;
            if (!map.has(name)) map.set(name, { name, code: info(name).code || '', periods: 0, reasons: [], rate: 455 });
            const e = map.get(name);
            e.periods += reasonOf(r, e);
        });
        sheets[key].rows = [...map.values()].map(e => ({ ...e, reason: e.reasons.join('；') }));
    };
    const cellSourceOf = r => {
        const leave = feeState.funding.teachers.find(t => t.name === r.leaveTeacher);
        if (!leave) return '';
        const cell = leave.cells.find(c => c.weekday === '一二三四五'.indexOf(r.weekday) + 1 &&
            Number(c.period) === Number(r.period));
        return cell ? cell.source : '';
    };
    const basicOnly = r => { const s = cellSourceOf(r); return !s || s === '基本'; };
    agg('公假代課費', r => r.action !== '調課' && ((r.leaveType === '公假' && basicOnly(r)) || /專長課停練|段考停課/.test(r.leaveType || '')) && r.fee !== '自費' && Number(r.period) !== 8, r => r.subTeacher,
        (r, e) => { e.reasons.push(`${r.month}/${r.day}代${r.leaveTeacher}1節`); return 1; });
    agg('偒病假代課費', r => r.action !== '調課' && sickTypes.includes(r.leaveType) && r.fee !== '自費' && Number(r.period) !== 8 && basicOnly(r), r => r.subTeacher,
        (r, e) => { e.reasons.push(`${r.month}/${r.day}代${r.leaveTeacher}1節`); return 1; });
    const tutorDays = new Set();
    agg('代導費', r => r.actingTutor, r => r.actingTutor, (r, e) => {
        const k = r.actingTutor + '|' + r.month + '/' + r.day;
        if (tutorDays.has(k)) return 0;
        tutorDays.add(k);
        e.reasons.push(`${r.month}/${r.day}代${r.leaveTeacher}導師1天`);
        return 1;
    });
    Object.values(sheets).forEach(s=>{s.rows.sort((a,b)=>String(a.code||'ZZZZZ').localeCompare(String(b.code||'ZZZZZ')));s.rows.forEach(r=>{r._origAdd=r.add||0;r._origDeduct=r.deduct||0;});});
    feeState.preview = sheets;
    const mismatch = feeState.funding.teachers.filter(t => {
        const plan = Object.entries(t.weeklyCounts).reduce((sum, [k, v]) =>
            sum + (['基本','人事費','課稅及代課費','不須支付','第8節'].includes(k) ? 0 : v), 0);
        return (t.weeklyCounts['人事費'] || 0) !== t.target['人事費'] ||
               (t.weeklyCounts['課稅及代課費'] || 0) !== t.target['課稅及代課費'] ||
               plan !== t.target['計畫類'];
    }).map(t => t.name);
    document.getElementById('feePreview').innerHTML =
        (mismatch.length ? `<p style="color:#b45309">⚠ 定位標記與目標不一致 ${mismatch.length} 位（照標記計算）：${mismatch.join('、')}</p>` : '') +
        FEE_SHEETS.map(s => {
            const rows = sheets[s.key].rows;
            const total = rows.reduce((sum, r) => sum + (s.type === '代課' ? r.periods : r.monthly + (r.add||0) - (r.deduct||0)) * r.rate, 0);
            return `<details ${rows.length ? '' : ''} style="margin:8px 0;border:1px solid #e2e8f0;border-radius:10px;padding:10px">
              <summary style="cursor:pointer;font-weight:700">${feeState.label.replace('-','.')} ${s.key}：${rows.length} 人，鐘點費合計約 ${total.toLocaleString()} 元</summary>
              <div style="overflow:auto;max-height:320px;margin-top:8px"><table class="leave-stage-table"><thead><tr>
              ${s.type === '代課' ? '<th>代課教師</th><th>節數</th><th>原因</th>' : '<th>姓名</th><th>每週</th><th>當月</th><th>代課增</th><th>請假扣</th>'}
              </tr></thead><tbody>
              ${rows.map((r, i) => s.type === '代課'
                ? `<tr><td>${escText(r.name)}</td><td>${r.periods}</td><td style="text-align:left">${escText(r.reason)}</td></tr>`
                : `<tr><td>${escText(r.name)}</td><td>${r.weekly}</td><td>${r.monthly}</td>
                   <td><input type="number" min="0" value="${r.add}" style="width:64px" onchange="feeEditRow('${s.key}',${i},'add',this.value)"></td>
                   <td><input type="number" min="0" value="${r.deduct}" style="width:64px" onchange="feeEditRow('${s.key}',${i},'deduct',this.value)"></td></tr>`).join('')}
              </tbody></table></div></details>`;
        }).join('');
}
function feeEditRow(key, i, field, value) {
    const r = feeState.preview[key].rows[i];
    r[field] = Number(value) || 0;
    const notes = [];
    if ((r.add||0) !== r._origAdd) notes.push('代課增' + r.add + '節');
    if ((r.deduct||0) !== r._origDeduct) notes.push('請假扣' + r.deduct + '節');
    const base = (r.remark || '').replace(/；?代課增\d+節/g,'').replace(/；?請假扣\d+節/g,'');
    r.remark = [base, notes.join('；')].filter(Boolean).join('；');
}
async function exportFeeExcel() {
    if (!feeState.preview) calcFeePreview();
    try {
        const r = await leaveApiPost({ action: 'feeExport', label: feeState.label, sheets: feeState.preview });
        if (!r.success) { alert('❌ ' + r.message); return; }
        const bytes = Uint8Array.from(atob(r.base64), c => c.charCodeAt(0));
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([bytes],
            { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
        a.download = r.fileName;
        a.click();
        URL.revokeObjectURL(a.href);
    } catch (err) { alert('匯出失敗：' + err.message); }
}

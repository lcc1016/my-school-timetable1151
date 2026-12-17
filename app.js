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


const PERIODS_ALL   = [0, 1, 2, 3, 4, 5, 6, 7, 8]; // 定義所有節次陣列 (0=早自習, 1~8=第1~8節)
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

    if (typeof CONFIG !== 'undefined' && CONFIG.SEMESTERS && semLabel && CONFIG.SEMESTERS[semLabel]) { 
        const semObj = CONFIG.SEMESTERS[semLabel]; 
        if (typeof semObj === 'string') { 
            csvUrl = semObj; 
        } else if (typeof semObj === 'object') { 
            csvUrl = semObj.csv || csvUrl; 
            jsonUrl = semObj.homerooms || jsonUrl; 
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

        let lockUrl = (typeof CONFIG !== 'undefined' && CONFIG.LOCKED_COURSES_URL) ? CONFIG.LOCKED_COURSES_URL : './locked_courses.json'; 
        try { 
            const lockRes = await fetch(lockUrl); 
            if (lockRes.ok) lockedData = await lockRes.json(); 
            else lockedData = {}; 
        } catch (e) { lockedData = {}; } 

        let lockP8Url = (typeof CONFIG !== 'undefined' && CONFIG.LOCKED_COURSES_P8_URL) ? CONFIG.LOCKED_COURSES_P8_URL : './8locked_courses.json'; 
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

/* ═══════════════════════════════════════════════════════════
    填充查詢 UI
═══════════════════════════════════════════════════════════ */ 
function populateQueryUI() { 
    populateGradeSelect('sel7',  classGroups['七年級']); 
    populateGradeSelect('sel8',  classGroups['八年級']); 
    populateGradeSelect('sel9',  classGroups['九年級']); 
    populateGradeSelect('selSp', classGroups['特殊班']); 

    const subjectSel = document.getElementById('subjectSelect'); 
    if (subjectSel) { 
        subjectSel.innerHTML = '<option value="">— 選擇科目 —</option>'; 

        // 1. 定義要置頂排序的科目清單（語法引號已修正）
        const topSubjects = ['國語文', '英語文', '本土語文', '數學', '生物', '地理', '歷史', '公民與社會', '理化', '地球科學', '輔導', '家政', '童軍', '生活科技', '資訊科技', '音樂', '視覺藝術', '表演藝術', '體育', '健康教育'];

        // 建立「筆劃排序器」（zh-TW 搭配 stroke 排序法，按第一字筆劃由少至多排序）
        const strokeCollator = new Intl.Collator('zh-TW-u-co-stroke', { numeric: true });

        // 2. 取得所有科目並執行客製化排序
        const sortedSubjects = Object.keys(subjectTeachers).sort((a, b) => {
            const indexA = topSubjects.indexOf(a);
            const indexB = topSubjects.indexOf(b);

            // 情況 A：兩者都在置頂清單中，按置頂清單順序排序
            if (indexA !== -1 && indexB !== -1) {
                return indexA - indexB;
            }
            // 情況 B：a 在置頂清單中，a 往前排
            if (indexA !== -1) {
                return -1;
            }
            // 情況 C：b 在置頂清單中，b 往前排
            if (indexB !== -1) {
                return 1;
            }
            // 情況 D：兩者都不在置頂清單中，按第一個字的「筆劃由少至多」排序
            return strokeCollator.compare(a, b);
        });

        // 3. 將排序後的科目渲染至下拉選單
        sortedSubjects.forEach(s => {
            const opt = document.createElement('option'); 
            opt.value = s; 
            opt.textContent = s; 
            subjectSel.appendChild(opt); 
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
            <form id="patrolAuthCard" autocomplete="off">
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
                    error.textContent = (data && data.message) || '代碼錯誤，請確認後重新輸入。';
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

function openPatrolAuth() {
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

function switchTab(tab) {
    if (tab === 'patrol' && !patrolAuthenticated) { openPatrolAuth(); return; }
    const tabs = {
        class: ['tabClass', 'panelClass'],
        teacher: ['tabTeacher', 'panelTeacher'],
        patrol: ['tabPatrol', 'panelPatrol']
    };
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
   上課中→該節；下課→下一節；午休→第5節；早自習/第1節前→第1節；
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
            <div class="period-num">早自習</div>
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
function showAvailableTeachers(subject, day, period, className) { 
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

    const primaryTeachers = (subjectTeachers[baseSubject] || []).filter(teacher => { 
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

    const periodText = period === 0 ? '早自習' : `第 ${period} 節`; 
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

        const otherSectionTitle = (period === 8) ? '該班第八節其他任課空堂教師' : '該班其他科目空堂教師'; 
        html += `<div class="sub-group-title mt-3">${otherSectionTitle}：</div>`; 
        if (otherTeachersMap.size === 0) { 
            html += `<p class="no-teacher-msg">無其他科目空堂教師</p>`; 
        } else { 
            html += '<div class="teacher-grid" style="display:flex; flex-wrap:wrap; gap:8px; justify-content:center;">'; 
            otherTeachersMap.forEach((subjs, t) => { 
                const subjTags = Array.from(subjs).join('、'); 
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
    return (str || '')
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
    initViewCounter(); 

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

/**
 * ============================================================
 *  課表查詢系統 - 系統設定檔 (config.js)
 *  民雄國中
 * ============================================================
 */

const CONFIG = {
    // ── 學校名稱設定 ───────────────────────────────────────
    SCHOOL_NAME: '民雄國中',

    // ── 學期與資料來源設定 ─────────────────────────────────
    // 每個學期的資料檔都帶學期別，選單切換學期時整組跟著換。
    // 新學期上線時照 115-1 的格式加一組（檔名改 11502），並把資料檔放進專案根目錄：
    // '115-2': { csv: './teacher_11502.csv', homerooms: './homerooms_11502.json',
    //            locked: './locked_courses_11502.json', lockedP8: './8locked_courses_11502.json',
    //            p8Image: './11502_8.jpg' }
    SEMESTERS: {
        '115-1': {
            csv: './teacher_11501.csv',
            homerooms: './homerooms_11501.json',
            locked: './locked_courses_11501.json',
            lockedP8: './8locked_courses_11501.json',
            p8Image: 'https://lcc1016.github.io/115class_serch_patrolling_recoded/11501_8.jpg'
        }
    },

    // ── 請假排代寫入後端（Apps Script 網頁應用程式 URL，部署後填入） ──
    LEAVE_API_URL: 'https://script.google.com/macros/s/AKfycbwDhKPuJq7msCLcSf1c7lsQk-Sjn6odN8W2HWGezqHA0dgOQIxrYvolgXkg1Ko9l2-P1g/exec',

    // ── 節次時間表 ─────────────────────────────────────────
    PERIOD_TIMES: {
        0: { start: '07:35', end: '08:10' }, // 早自習
        1: { start: '08:20', end: '09:05' }, // 第 1 節
        2: { start: '09:15', end: '10:00' }, // 第 2 節
        3: { start: '10:10', end: '10:55' }, // 第 3 節
        4: { start: '11:05', end: '11:50' }, // 第 4 節
        lunch: { start: '12:20', end: '13:00' }, // 午休
        5: { start: '13:10', end: '13:55' }, // 第 5 節
        6: { start: '14:05', end: '14:50' }, // 第 6 節
        7: { start: '15:05', end: '15:50' }, // 第 7 節
        8: { start: '16:00', end: '16:45' }  // 第 8 節
    }
};
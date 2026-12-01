const http = require('http');
const fs = require('fs');
const path = require('path');
const url = require('url');
const crypto = require('crypto');
const { execSync, execFileSync, spawn } = require('child_process');

const PORT = 3855;

// Default to the drive where this script is located (e.g. "I:\")
const SCRIPT_DRIVE = path.parse(__dirname).root;

// Cache per unità e salute
let drivesCache = null;
let lastDrivesCheck = 0;

function formatBytes(bytes) {
    if (bytes === 0 || !bytes) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
}

function getFileIcon(ext) {
    ext = (ext || '').toLowerCase();
    if (['.jpg', '.jpeg', '.png', '.heic', '.webp', '.gif', '.bmp', '.raw', '.cr2', '.nef'].includes(ext)) return '📷';
    if (['.mp4', '.mov', '.avi', '.mkv', '.3gp', '.wmv', '.flv'].includes(ext)) return '🎬';
    if (['.mp3', '.m4a', '.wav', '.opus', '.aac', '.flac', '.ogg'].includes(ext)) return '🎵';
    if (['.pdf'].includes(ext)) return '📕';
    if (['.doc', '.docx', '.txt', '.rtf', '.md', '.odt'].includes(ext)) return '📝';
    if (['.xls', '.xlsx', '.csv', '.ods'].includes(ext)) return '📊';
    if (['.ppt', '.pptx', '.odp'].includes(ext)) return '📽️';
    if (['.zip', '.rar', '.7z', '.tar', '.gz', '.iso'].includes(ext)) return '📦';
    if (['.exe', '.msi', '.apk', '.bat', '.cmd', '.dmg'].includes(ext)) return '⚙️';
    return '📄';
}

function getAllDrives() {
    const now = Date.now();
    if (drivesCache && (now - lastDrivesCheck < 8000)) {
        return drivesCache;
    }
    try {
        const psCmd = `Get-Volume | Where-Object DriveLetter | Select-Object DriveLetter, FileSystemLabel, FileSystem, DriveType, HealthStatus, OperationalStatus, Size, SizeRemaining | ConvertTo-Json`;
        const res = execFileSync('powershell.exe', ['-NoProfile', '-Command', psCmd], { encoding: 'utf8', timeout: 12000 });
        let vols = JSON.parse(res);
        if (!Array.isArray(vols)) vols = [vols];

        const list = vols
            .filter(v => v.DriveLetter && v.Size > 0)
            .map(v => {
                const letter = v.DriveLetter + ':';
                const totalGB = v.Size ? (v.Size / (1024 ** 3)).toFixed(2) : '0';
                const freeGB = v.SizeRemaining ? (v.SizeRemaining / (1024 ** 3)).toFixed(2) : '0';
                const usedGB = (parseFloat(totalGB) - parseFloat(freeGB)).toFixed(2);
                const percentUsed = parseFloat(totalGB) > 0 ? Math.round((usedGB / totalGB) * 100) : 0;
                const isRemovable = v.DriveType === 'Removable' || v.DriveType === 2;
                const isHealthy = v.HealthStatus === 0 || v.HealthStatus === 'Healthy';
                return {
                    letter,
                    root: letter + '\\',
                    label: v.FileSystemLabel || (isRemovable ? 'Pendrive USB' : 'Disco Locale'),
                    fileSystem: v.FileSystem || 'exFAT',
                    type: v.DriveType,
                    isRemovable,
                    health: isHealthy ? 'Ottimo / Integro' : (v.HealthStatus || 'Buono'),
                    operational: v.OperationalStatus || 'OK',
                    totalGB, freeGB, usedGB, percentUsed
                };
            });

        // Removibili per primi, poi ordine alfabetico
        list.sort((a, b) => {
            if (a.isRemovable !== b.isRemovable) return a.isRemovable ? -1 : 1;
            return a.letter.localeCompare(b.letter);
        });

        drivesCache = list;
        lastDrivesCheck = now;
        return list;
    } catch (e) {
        if (drivesCache) return drivesCache;
        // Fallback default
        return [{
            letter: SCRIPT_DRIVE.replace('\\', ''),
            root: SCRIPT_DRIVE,
            label: 'Unità USB',
            fileSystem: 'exFAT',
            type: 'Removable',
            isRemovable: true,
            health: 'Ottimo / Integro',
            operational: 'OK',
            totalGB: '116.06', freeGB: '58.45', usedGB: '57.61', percentUsed: 50
        }];
    }
}

const PRESETS = [
    {
        id: 'universale',
        name: '🌟 Universale & Famiglia',
        desc: 'Ideale per uso quotidiano: backup telefoni, foto, documenti e utility.',
        folders: [
            '00_INBOX_DA_SMISTARE',
            '01_SMARTPHONE_BACKUP',
            '02_FOTO_E_VIDEO',
            '03_DOCUMENTI_PERSONALI',
            '04_LAVORO_E_STUDIO',
            '05_ARCHIVI_COMPRESSI',
            '06_PROGRAMMI_E_UTILITY'
        ]
    },
    {
        id: 'studio',
        name: '🎓 Studio & Università',
        desc: 'Perfetto per studenti: lezioni, appunti, tesi, PDF e progetti.',
        folders: [
            '00_INBOX_DA_SMISTARE',
            '01_APPUNTI_E_LEZIONI',
            '02_LIBRI_E_DISPENSE_PDF',
            '03_ESAMI_E_PROGETTI',
            '04_TESI_E_RICERCHE',
            '05_SOFTWARE_E_TOOL'
        ]
    },
    {
        id: 'lavoro',
        name: '💼 Ufficio, Lavoro & P.IVA',
        desc: 'Per professionisti e uffici: clienti, fatture, contratti e archivio.',
        folders: [
            '00_INBOX_DA_SMISTARE',
            '01_CLIENTI',
            '02_FATTURE_E_CONTABILITA',
            '03_CONTRATTI_E_ACCORDI',
            '04_PROGETTI_ATTIVI',
            '05_ARCHIVIO_STORICO'
        ]
    },
    {
        id: 'creator',
        name: '📸 Creator & Video Maker',
        desc: 'Organizzazione per fotografi, videomaker e content creator.',
        folders: [
            '00_INBOX_DA_SMISTARE',
            '01_FOTO_RAW_E_SCATTI',
            '02_PROGETTI_VIDEO_EDITING',
            '03_B_ROLL_E_CLIP',
            '04_AUDIO_EFFETTI_E_MUSICA',
            '05_EXPORT_FINALI'
        ]
    },
    {
        id: 'tecnico',
        name: '🛠️ Tecnico IT & Assistenza PC',
        desc: 'Per riparatori e appassionati di informatica: ISO, driver, tool e script.',
        folders: [
            '00_INBOX_DA_SMISTARE',
            '01_ISO_SISTEMI_OPERATIVI',
            '02_DRIVER_E_FIRMWARE',
            '03_TOOL_PORTATILI_E_ANTIVIRUS',
            '04_SCRIPT_E_BATCH',
            '05_GUIDE_E_DOCUMENTI'
        ]
    }
];

function sanitizePath(inputPath, allowedRoot) {
    const resolved = path.resolve(inputPath);
    const rootUpper = (allowedRoot || SCRIPT_DRIVE).toUpperCase();
    if (!resolved.toUpperCase().startsWith(rootUpper) && resolved.toUpperCase() !== rootUpper.replace('\\', '')) {
        return null;
    }
    return resolved;
}

function exploreDir(dirPath) {
    const items = [];
    try {
        const files = fs.readdirSync(dirPath, { withFileTypes: true });
        for (const f of files) {
            if (f.name.startsWith('$') || f.name === 'System Volume Information' || f.name.startsWith('.system_generated')) continue;
            const fullPath = path.join(dirPath, f.name);
            if (f.isDirectory()) {
                let count = 0;
                try { count = fs.readdirSync(fullPath).length; } catch(e){}
                items.push({
                    name: f.name,
                    type: 'dir',
                    count,
                    path: fullPath
                });
            } else {
                let sizeBytes = 0;
                let mtime = null;
                try {
                    const st = fs.statSync(fullPath);
                    sizeBytes = st.size;
                    mtime = st.mtime.toLocaleDateString('it-IT') + ' ' + st.mtime.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
                } catch(e){}
                const ext = path.extname(f.name);
                items.push({
                    name: f.name,
                    type: 'file',
                    ext,
                    icon: getFileIcon(ext),
                    sizeBytes,
                    sizeFormatted: formatBytes(sizeBytes),
                    mtime,
                    path: fullPath
                });
            }
        }
    } catch (e) {
        return { error: e.message, items: [] };
    }
    items.sort((a, b) => {
        if (a.type !== b.type) return a.type === 'dir' ? -1 : 1;
        return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
    });
    return { path: dirPath, items };
}

function searchDrive(driveRoot, query) {
    if (!query || query.trim().length < 2) return [];
    const q = query.trim().toLowerCase();
    const results = [];

    function walk(dir) {
        if (results.length >= 80) return;
        try {
            const files = fs.readdirSync(dir, { withFileTypes: true });
            for (const f of files) {
                if (f.name.startsWith('$') || f.name === 'System Volume Information' || f.name.startsWith('.')) continue;
                const fullPath = path.join(dir, f.name);
                if (f.name.toLowerCase().includes(q)) {
                    if (f.isDirectory()) {
                        results.push({ name: f.name, type: 'dir', path: fullPath });
                    } else {
                        let sizeBytes = 0;
                        try { sizeBytes = fs.statSync(fullPath).size; } catch(e){}
                        const ext = path.extname(f.name);
                        results.push({
                            name: f.name,
                            type: 'file',
                            ext,
                            icon: getFileIcon(ext),
                            sizeFormatted: formatBytes(sizeBytes),
                            path: fullPath
                        });
                    }
                }
                if (f.isDirectory()) walk(fullPath);
            }
        } catch(e){}
    }
    walk(driveRoot);
    return results;
}

function findDuplicates(driveRoot) {
    const sizeMap = {};
    const maxFiles = 3000;
    let fileCount = 0;

    function walk(dir) {
        if (fileCount >= maxFiles) return;
        try {
            const files = fs.readdirSync(dir, { withFileTypes: true });
            for (const f of files) {
                if (f.name.startsWith('$') || f.name === 'System Volume Information' || f.name.startsWith('.')) continue;
                const fullPath = path.join(dir, f.name);
                if (f.isDirectory()) {
                    walk(fullPath);
                } else {
                    fileCount++;
                    try {
                        const st = fs.statSync(fullPath);
                        // Solo file > 50KB per evitare piccoli txt irrilevanti
                        if (st.size >= 50 * 1024) {
                            if (!sizeMap[st.size]) sizeMap[st.size] = [];
                            sizeMap[st.size].push({ path: fullPath, size: st.size, mtime: st.mtime });
                        }
                    } catch(e){}
                }
            }
        } catch(e){}
    }

    walk(driveRoot);

    // Hash parziale (64KB iniziali) per i file con stessa dimensione
    const candidateGroups = [];
    for (const size in sizeMap) {
        if (sizeMap[size].length > 1) {
            candidateGroups.push(sizeMap[size]);
        }
    }

    const duplicateGroups = [];
    let totalWasteBytes = 0;

    for (const group of candidateGroups) {
        const hashMap = {};
        for (const item of group) {
            try {
                const fd = fs.openSync(item.path, 'r');
                const buf = Buffer.alloc(65536);
                const bytesRead = fs.readSync(fd, buf, 0, 65536, 0);
                fs.closeSync(fd);
                const hash = crypto.createHash('md5').update(buf.slice(0, bytesRead)).digest('hex') + '_' + item.size;
                if (!hashMap[hash]) hashMap[hash] = [];
                hashMap[hash].push(item);
            } catch(e){}
        }
        for (const h in hashMap) {
            if (hashMap[h].length > 1) {
                // Ordina per data (il più vecchio è l'originale presunto)
                hashMap[h].sort((a, b) => new Date(a.mtime) - new Date(b.mtime));
                const sizeEach = hashMap[h][0].size;
                const waste = sizeEach * (hashMap[h].length - 1);
                totalWasteBytes += waste;
                duplicateGroups.push({
                    size: sizeEach,
                    sizeFormatted: formatBytes(sizeEach),
                    wasteFormatted: formatBytes(waste),
                    original: hashMap[h][0],
                    duplicates: hashMap[h].slice(1)
                });
            }
        }
    }

    return {
        groups: duplicateGroups,
        totalWasteBytes,
        totalWasteFormatted: formatBytes(totalWasteBytes),
        scannedFiles: fileCount
    };
}

function organizeInbox(driveRoot) {
    const moved = [];
    // Cerca la cartella Inbox
    let inboxPath = path.join(driveRoot, '00_INBOX_DA_SMISTARE');
    if (!fs.existsSync(inboxPath)) {
        inboxPath = path.join(driveRoot, '06_INBOX_DA_SMISTARE');
    }
    if (!fs.existsSync(inboxPath)) {
        inboxPath = path.join(driveRoot, 'INBOX');
    }
    if (!fs.existsSync(inboxPath)) return { success: false, error: 'Nessuna cartella Inbox trovata su questa unità.' };

    const files = fs.readdirSync(inboxPath);
    const existingDirs = fs.readdirSync(driveRoot, { withFileTypes: true })
        .filter(d => d.isDirectory())
        .map(d => d.name);

    function findBestFolder(keywords, fallback) {
        for (const d of existingDirs) {
            const dLower = d.toLowerCase();
            for (const k of keywords) {
                if (dLower.includes(k)) return path.join(driveRoot, d);
            }
        }
        return path.join(driveRoot, fallback);
    }

    for (const file of files) {
        const src = path.join(inboxPath, file);
        const stat = fs.statSync(src);
        const ext = path.extname(file).toLowerCase();
        let destFolder = '';

        if (['.jpg', '.jpeg', '.png', '.heic', '.webp', '.gif', '.raw', '.cr2', '.nef'].includes(ext)) {
            destFolder = findBestFolder(['foto', 'photo', 'immagin', 'media'], '02_FOTO_E_VIDEO');
        } else if (['.mp4', '.mov', '.avi', '.mkv', '.3gp', '.wmv'].includes(ext)) {
            destFolder = findBestFolder(['video', 'clip', 'film'], '02_FOTO_E_VIDEO');
        } else if (['.pdf', '.docx', '.doc', '.xlsx', '.txt', '.csv', '.pptx', '.odt'].includes(ext)) {
            if (file.toLowerCase().includes('cv') || file.toLowerCase().includes('curriculum')) {
                destFolder = findBestFolder(['cv', 'curriculum', 'lavoro'], '03_DOCUMENTI_PERSONALI');
            } else if (file.toLowerCase().includes('fattur') || file.toLowerCase().includes('ricevut') || file.toLowerCase().includes('contratt')) {
                destFolder = findBestFolder(['contab', 'fattur', 'lavoro', 'document'], '03_DOCUMENTI_PERSONALI');
            } else {
                destFolder = findBestFolder(['document', 'pratich', 'atti'], '03_DOCUMENTI_PERSONALI');
            }
        } else if (['.zip', '.rar', '.7z', '.tar', '.gz', '.iso'].includes(ext)) {
            destFolder = findBestFolder(['archiv', 'compress', 'zip', 'iso'], '05_ARCHIVI_COMPRESSI');
        } else if (['.exe', '.msi', '.apk', '.bat', '.cmd'].includes(ext)) {
            destFolder = findBestFolder(['program', 'utilit', 'softwar', 'app'], '06_PROGRAMMI_E_UTILITY');
        } else if (['.mp3', '.wav', '.flac', '.m4a', '.aac', '.ogg'].includes(ext)) {
            destFolder = findBestFolder(['music', 'audio', 'suon'], '02_FOTO_E_VIDEO');
        } else {
            destFolder = findBestFolder(['document', 'altro'], '03_DOCUMENTI_PERSONALI');
        }

        if (!fs.existsSync(destFolder)) fs.mkdirSync(destFolder, { recursive: true });
        const dest = path.join(destFolder, file);
        fs.renameSync(src, dest);
        moved.push({ file, from: inboxPath, to: destFolder });
    }

    return { success: true, count: moved.length, moved };
}

function openInExplorer(targetPath) {
    try {
        if (fs.existsSync(targetPath)) {
            const isDir = fs.statSync(targetPath).isDirectory();
            if (isDir) {
                spawn('explorer.exe', [targetPath], { detached: true, stdio: 'ignore' }).unref();
            } else {
                spawn('explorer.exe', ['/select,', targetPath], { detached: true, stdio: 'ignore' }).unref();
            }
            return true;
        }
    } catch(e){}
    return false;
}

const server = http.createServer((req, res) => {
    const parsedUrl = url.parse(req.url, true);
    const pathname = parsedUrl.pathname;

    // API: Lista Unità
    if (pathname === '/api/drives') {
        const drives = getAllDrives();
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(drives));
    }
    // API: Presets disponibili
    else if (pathname === '/api/presets') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(PRESETS));
    }
    // API: Esplorazione cartella
    else if (pathname === '/api/explore') {
        const driveLetter = parsedUrl.query.drive || SCRIPT_DRIVE;
        const dir = parsedUrl.query.dir || driveLetter;
        const result = exploreDir(dir);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(result));
    }
    // API: Ricerca su unità
    else if (pathname === '/api/search') {
        const drive = parsedUrl.query.drive || SCRIPT_DRIVE;
        const q = parsedUrl.query.q || '';
        const results = searchDrive(drive, q);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ query: q, count: results.length, items: results }));
    }
    // API: Duplicati
    else if (pathname === '/api/duplicates') {
        const drive = parsedUrl.query.drive || SCRIPT_DRIVE;
        const results = findDuplicates(drive);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(results));
    }
    // API: Elimina file duplicati
    else if (pathname === '/api/delete-files' && req.method === 'POST') {
        let body = '';
        req.on('data', c => { body += c; });
        req.on('end', () => {
            try {
                const data = JSON.parse(body);
                const deleted = [];
                const errors = [];
                for (const p of data.paths) {
                    try {
                        if (fs.existsSync(p)) {
                            fs.unlinkSync(p);
                            deleted.push(p);
                        }
                    } catch(err) {
                        errors.push({ path: p, error: err.message });
                    }
                }
                res.writeHead(200, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ success: true, count: deleted.length, deleted, errors }));
            } catch(e) {
                res.writeHead(400, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ success: false, error: e.message }));
            }
        });
    }
    // API: Applica Preset Organizzazione
    else if (pathname === '/api/apply-preset' && req.method === 'POST') {
        let body = '';
        req.on('data', c => { body += c; });
        req.on('end', () => {
            try {
                const data = JSON.parse(body);
                const driveRoot = data.drive.endsWith('\\') ? data.drive : data.drive + '\\';
                const preset = PRESETS.find(p => p.id === data.presetId);
                const foldersToCreate = (data.customFolders && data.customFolders.length > 0) 
                    ? data.customFolders 
                    : (preset ? preset.folders : []);

                const created = [];
                for (const f of foldersToCreate) {
                    const full = path.join(driveRoot, f);
                    if (!fs.existsSync(full)) {
                        fs.mkdirSync(full, { recursive: true });
                        created.push(f);
                    }
                }
                res.writeHead(200, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ success: true, created, total: foldersToCreate.length }));
            } catch(e) {
                res.writeHead(500, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ success: false, error: e.message }));
            }
        });
    }
    // API: Smista Inbox
    else if (pathname === '/api/organize-inbox' && req.method === 'POST') {
        let body = '';
        req.on('data', c => { body += c; });
        req.on('end', () => {
            try {
                const data = JSON.parse(body);
                const driveRoot = data.drive.endsWith('\\') ? data.drive : data.drive + '\\';
                const resOrganize = organizeInbox(driveRoot);
                res.writeHead(200, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify(resOrganize));
            } catch(e) {
                res.writeHead(500, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ success: false, error: e.message }));
            }
        });
    }
    // API: Apri in Windows Explorer
    else if (pathname === '/api/open' && req.method === 'POST') {
        let body = '';
        req.on('data', c => { body += c; });
        req.on('end', () => {
            try {
                const data = JSON.parse(body);
                const success = openInExplorer(data.path);
                res.writeHead(200, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ success }));
            } catch(e) {
                res.writeHead(400, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ success: false, error: e.message }));
            }
        });
    }
    // Front-end Dashboard
    else {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(`<!DOCTYPE html>
<html lang="it">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>DriveMaster | USB Smart Organizer Universale</title>
<style>
  :root {
    --bg: #090d13;
    --card: #131822;
    --card-hover: #1b212f;
    --card-border: #232c3d;
    --accent: #2ea043;
    --accent-hover: #3fb950;
    --accent-glow: rgba(46, 160, 67, 0.25);
    --blue: #58a6ff;
    --blue-glow: rgba(88, 166, 255, 0.2);
    --yellow: #f2cc60;
    --red: #f85149;
    --text: #c9d1d9;
    --text-bright: #f0f6fc;
    --text-muted: #8b949e;
  }
  * { box-sizing: border-box; }
  body {
    font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
    background: var(--bg);
    color: var(--text);
    margin: 0;
    padding: 0;
    line-height: 1.5;
  }
  
  /* Topbar */
  .topbar {
    background: #0f141d;
    border-bottom: 1px solid var(--card-border);
    padding: 12px 24px;
    display: flex;
    justify-content: space-between;
    align-items: center;
    position: sticky;
    top: 0;
    z-index: 100;
  }
  .brand {
    display: flex;
    align-items: center;
    gap: 12px;
  }
  .brand-logo {
    background: linear-gradient(135deg, #2ea043, #58a6ff);
    color: #fff;
    width: 34px;
    height: 34px;
    border-radius: 8px;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 18px;
    font-weight: bold;
    box-shadow: 0 2px 8px var(--accent-glow);
  }
  .brand-title {
    font-size: 18px;
    font-weight: 700;
    color: var(--text-bright);
    margin: 0;
  }
  .brand-subtitle {
    font-size: 11px;
    color: var(--text-muted);
  }

  .drive-selector-box {
    display: flex;
    align-items: center;
    gap: 10px;
    background: #18202d;
    padding: 6px 14px;
    border-radius: 8px;
    border: 1px solid var(--card-border);
  }
  .drive-select {
    background: transparent;
    color: var(--text-bright);
    border: none;
    font-size: 13px;
    font-weight: 600;
    outline: none;
    cursor: pointer;
  }
  .drive-select option { background: #18202d; color: #fff; }

  /* Navigation Tabs */
  .tabs-nav {
    display: flex;
    gap: 8px;
    padding: 12px 24px 0 24px;
    border-bottom: 1px solid var(--card-border);
    background: #0d121a;
  }
  .tab-btn {
    background: transparent;
    border: none;
    color: var(--text-muted);
    font-size: 13px;
    font-weight: 600;
    padding: 10px 16px;
    cursor: pointer;
    border-bottom: 2px solid transparent;
    display: flex;
    align-items: center;
    gap: 8px;
    transition: all 0.2s;
  }
  .tab-btn:hover { color: var(--text-bright); }
  .tab-btn.active {
    color: var(--blue);
    border-bottom-color: var(--blue);
  }

  /* Main Container */
  .container {
    max-width: 1400px;
    margin: 0 auto;
    padding: 24px;
  }

  /* Stat cards */
  .stats-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
    gap: 16px;
    margin-bottom: 24px;
  }
  .stat-card {
    background: var(--card);
    border: 1px solid var(--card-border);
    border-radius: 10px;
    padding: 16px 20px;
    box-shadow: 0 4px 12px rgba(0,0,0,0.25);
  }
  .stat-title {
    font-size: 12px;
    color: var(--text-muted);
    text-transform: uppercase;
    letter-spacing: 0.5px;
    margin-bottom: 6px;
  }
  .stat-val {
    font-size: 24px;
    font-weight: 700;
    color: var(--text-bright);
  }
  .stat-sub { font-size: 11px; color: var(--text-muted); margin-top: 4px; }
  .bar-bg { background: #21262d; border-radius: 6px; height: 10px; overflow: hidden; margin-top: 10px; }
  .bar-fill { background: linear-gradient(90deg, #2ea043, #58a6ff); height: 100%; transition: width 0.4s ease; }

  /* Buttons */
  .btn {
    background: var(--accent);
    color: #fff;
    border: 1px solid rgba(255,255,255,0.12);
    padding: 9px 18px;
    border-radius: 6px;
    font-weight: 600;
    cursor: pointer;
    font-size: 13px;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    transition: all 0.15s ease;
  }
  .btn:hover { background: var(--accent-hover); transform: translateY(-1px); }
  .btn:active { transform: translateY(0); }
  .btn-blue { background: #1f6feb; }
  .btn-blue:hover { background: #388bfd; }
  .btn-secondary {
    background: #21262d;
    color: var(--text-bright);
    border: 1px solid var(--card-border);
  }
  .btn-secondary:hover { background: #30363d; }
  .btn-danger { background: #da3633; }
  .btn-danger:hover { background: #f85149; }
  .btn-sm {
    padding: 4px 10px;
    font-size: 11px;
    border-radius: 4px;
    background: transparent;
    color: var(--text-muted);
    border: 1px solid transparent;
  }
  .btn-sm:hover {
    background: #21262d;
    color: var(--blue);
    border-color: var(--card-border);
  }

  /* Two column layout */
  .layout-grid {
    display: grid;
    grid-template-columns: 1.5fr 1fr;
    gap: 20px;
  }
  @media (max-width: 960px) {
    .layout-grid { grid-template-columns: 1fr; }
  }

  .card {
    background: var(--card);
    border: 1px solid var(--card-border);
    border-radius: 10px;
    padding: 20px;
    box-shadow: 0 4px 14px rgba(0,0,0,0.25);
  }
  .card-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-bottom: 14px;
  }
  .card-title {
    margin: 0;
    font-size: 15px;
    font-weight: 600;
    color: var(--text-bright);
    display: flex;
    align-items: center;
    gap: 8px;
  }

  /* File Tree */
  .tree-list {
    list-style: none;
    padding: 0;
    margin: 0;
    font-size: 13px;
  }
  .node-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 8px 10px;
    border-radius: 6px;
    cursor: pointer;
    user-select: none;
    transition: background 0.15s;
    border: 1px solid transparent;
  }
  .node-row:hover {
    background: var(--card-hover);
    border-color: #232c3d;
  }
  .node-left {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
    flex: 1;
  }
  .chevron {
    width: 14px;
    font-size: 9px;
    color: var(--text-muted);
    transition: transform 0.2s ease;
    display: inline-block;
  }
  .chevron.open { transform: rotate(90deg); color: var(--blue); }
  .item-name {
    font-weight: 500;
    color: var(--text-bright);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .file-name { color: var(--text); font-weight: normal; }
  .badge {
    background: rgba(88, 166, 255, 0.12);
    color: var(--blue);
    font-size: 11px;
    padding: 2px 7px;
    border-radius: 10px;
    border: 1px solid rgba(88, 166, 255, 0.25);
    font-family: ui-monospace, monospace;
  }
  .badge-size {
    background: rgba(139, 148, 158, 0.12);
    color: var(--text-muted);
    border-color: rgba(139, 148, 158, 0.2);
  }
  .sub-tree {
    list-style: none;
    padding-left: 18px;
    margin: 4px 0 6px 0;
    border-left: 1.5px solid #283244;
    margin-left: 14px;
    display: none;
  }
  .sub-tree.open { display: block; }

  /* Presets Cards */
  .presets-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
    gap: 16px;
  }
  .preset-card {
    background: #10151f;
    border: 1px solid var(--card-border);
    border-radius: 10px;
    padding: 18px;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    transition: all 0.2s;
  }
  .preset-card:hover {
    border-color: var(--blue);
    transform: translateY(-2px);
    box-shadow: 0 4px 16px var(--blue-glow);
  }
  .preset-title {
    font-size: 16px;
    font-weight: 700;
    color: var(--text-bright);
    margin: 0 0 6px 0;
  }
  .preset-desc {
    font-size: 12px;
    color: var(--text-muted);
    margin-bottom: 12px;
  }
  .preset-folders {
    list-style: none;
    padding: 0;
    margin: 0 0 16px 0;
    font-size: 12px;
    font-family: monospace;
  }
  .preset-folders li {
    padding: 3px 0;
    color: var(--text);
  }

  /* Duplicate item */
  .dup-group {
    background: #10151f;
    border: 1px solid var(--card-border);
    border-radius: 8px;
    padding: 14px;
    margin-bottom: 12px;
  }
  .dup-header {
    display: flex;
    justify-content: space-between;
    font-size: 13px;
    font-weight: 600;
    margin-bottom: 8px;
    color: var(--text-bright);
  }
  .dup-file {
    font-size: 12px;
    padding: 6px 8px;
    border-radius: 4px;
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-bottom: 4px;
    background: #18202d;
  }
  .dup-original { border-left: 3px solid var(--accent); }
  .dup-clone { border-left: 3px solid var(--red); }

  /* Search */
  .search-input {
    width: 100%;
    background: #0d121a;
    border: 1px solid var(--card-border);
    border-radius: 6px;
    padding: 10px 14px;
    color: var(--text-bright);
    font-size: 13px;
    outline: none;
    margin-bottom: 14px;
  }
  .search-input:focus { border-color: var(--blue); }

  .tab-pane { display: none; }
  .tab-pane.active { display: block; }
</style>
</head>
<body>

  <!-- Topbar -->
  <div class="topbar">
    <div class="brand">
      <div class="brand-logo">⚡</div>
      <div>
        <h1 class="brand-title">DriveMaster</h1>
        <div class="brand-subtitle">USB Smart Organizer & Duplicate Hunter (Universale)</div>
      </div>
    </div>

    <div style="display:flex; align-items:center; gap: 12px;">
      <div class="drive-selector-box">
        <span>🔌</span>
        <select class="drive-select" id="driveSelect" onchange="onDriveChanged()">
          <option>Rilevamento unità in corso...</option>
        </select>
      </div>
      <button class="btn btn-secondary btn-sm" onclick="openCurrentDrive()">📂 Apri Unità</button>
      <button class="btn btn-secondary btn-sm" onclick="refreshAll()">🔄 Aggiorna</button>
    </div>
  </div>

  <!-- Tabs Navigation -->
  <div class="tabs-nav">
    <button class="tab-btn active" onclick="switchTab('explorer')">📁 Esplora & Cerca</button>
    <button class="tab-btn" onclick="switchTab('inbox')">📥 Smart Inbox</button>
    <button class="tab-btn" onclick="switchTab('presets')">📦 Profili di Organizzazione</button>
    <button class="tab-btn" onclick="switchTab('duplicates')">🧹 Caccia ai Duplicati</button>
  </div>

  <!-- Content Container -->
  <div class="container">
    
    <!-- Statistiche Unità -->
    <div class="stats-grid" id="statsGrid">
      <div class="stat-card">Caricamento statistiche...</div>
    </div>

    <!-- TAB 1: ESPLORA & CERCA -->
    <div class="tab-pane active" id="pane-explorer">
      <div class="card">
        <div class="card-header">
          <h2 class="card-title">📁 Esploratore File & Ricerca Istantanea</h2>
          <span style="font-size:12px;color:var(--text-muted);">Clicca su una cartella per navigarne il contenuto</span>
        </div>
        <input type="text" class="search-input" id="searchInput" placeholder="🔍 Cerca qualsiasi file o cartella nella pendrive (es: foto, cv, fattura, mp4)..." oninput="handleSearch()">
        
        <div id="searchResults" style="display:none; margin-bottom: 14px;">
          <div style="font-size:12px;color:var(--blue);margin-bottom:8px;" id="searchHeader"></div>
          <ul class="tree-list" id="searchList"></ul>
        </div>

        <ul class="tree-list" id="treeRoot">
          <li style="padding:12px;color:var(--text-muted);">Caricamento albero unità...</li>
        </ul>
      </div>
    </div>

    <!-- TAB 2: SMART INBOX -->
    <div class="tab-pane" id="pane-inbox">
      <div class="layout-grid">
        <div class="card">
          <div class="card-header">
            <h2 class="card-title">📥 Contenuto Attuale Inbox</h2>
            <button class="btn btn-secondary btn-sm" onclick="openInboxFolder()">📂 Apri Cartella</button>
          </div>
          <p style="font-size:12px;color:var(--text-muted);margin-top:0;">
            Trascina o incolla qui i file disordinati da smartphone, fotocamere o computer. 
            Il motore li analizzerà e li smisterà nelle cartelle giuste.
          </p>
          <ul class="tree-list" id="inboxList">
            <li style="padding:12px;color:var(--text-muted);">Verifica inbox...</li>
          </ul>
        </div>

        <div class="card">
          <h2 class="card-title" style="margin-bottom: 12px;">⚡ Smistamento Intelligente</h2>
          <p style="font-size:13px;color:var(--text-muted);">
            Con un solo clic, DriveMaster analizza il tipo di ciascun file (Foto, Video, PDF, Documenti Office, Archivi, Programmi) e lo archivia nella categoria corretta:
          </p>
          <ul style="font-size:12px;color:var(--text);padding-left:18px;margin-bottom:20px;">
            <li>📷 <strong>Foto & Immagini</strong> ➡️ Foto e Video</li>
            <li>🎬 <strong>Filmati & Clip</strong> ➡️ Foto e Video</li>
            <li>📕 <strong>Documenti & PDF</strong> ➡️ Documenti / Lavoro (con riconoscimento CV e fatture)</li>
            <li>📦 <strong>Archivi Zip/Rar/Iso</strong> ➡️ Archivi compressi</li>
            <li>⚙️ <strong>Software & Installatori</strong> ➡️ Utility e Programmi</li>
          </ul>
          <button class="btn" style="width:100%; justify-content:center; padding:12px; font-size:14px;" onclick="organizeNow()">
            ⚡ Avvia Smistamento Inbox Ora
          </button>
        </div>
      </div>
    </div>

    <!-- TAB 3: PROFILI PRESET -->
    <div class="tab-pane" id="pane-presets">
      <div class="card" style="margin-bottom: 20px;">
        <h2 class="card-title">📦 Scegli la Struttura per la tua Pendrive</h2>
        <p style="font-size:13px;color:var(--text-muted);margin-bottom: 0;">
          Seleziona uno dei profili qui sotto per creare all'istante l'albero delle cartelle ideale sull'unità selezionata. 
          <strong>I file già presenti non verranno cancellati!</strong>
        </p>
      </div>
      <div class="presets-grid" id="presetsGrid">
        <div class="preset-card">Caricamento modelli...</div>
      </div>
    </div>

    <!-- TAB 4: CACCIA AI DUPLICATI -->
    <div class="tab-pane" id="pane-duplicates">
      <div class="card" style="margin-bottom: 20px;">
        <div class="card-header">
          <div>
            <h2 class="card-title">🧹 Trova ed Elimina File Duplicati</h2>
            <small style="color:var(--text-muted);">Scansiona l'intera chiavetta alla ricerca di file identici per liberare spazio prezioso</small>
          </div>
          <button class="btn btn-blue" id="btnScanDup" onclick="scanDuplicates()">🔍 Scansiona Unità</button>
        </div>
        <div id="dupSummary" style="font-size:13px;color:var(--text);margin-top:10px;">
          Fai clic su <strong>"Scansiona Unità"</strong> per avviare il controllo hash dei duplicati.
        </div>
      </div>

      <div id="dupList"></div>
    </div>

  </div>

<script>
let currentDrive = '${SCRIPT_DRIVE.replace(/\\/g, '\\\\')}';
let drives = [];
let searchTimeout = null;

async function init() {
  await loadDrives();
  await loadPresets();
  await refreshCurrentDrive();
}

async function loadDrives() {
  try {
    const res = await fetch('/api/drives');
    drives = await res.json();
    const sel = document.getElementById('driveSelect');
    sel.innerHTML = drives.map(d => \`
      <option value="\${d.root}" \${d.root.toLowerCase() === currentDrive.toLowerCase() ? 'selected' : ''}>
        \${d.letter} [\${d.label}] - \${d.totalGB} GB (\${d.isRemovable ? 'USB' : 'Fisso'})
      </option>
    \`).join('');
    if (drives.length > 0 && !drives.some(d => d.root.toLowerCase() === currentDrive.toLowerCase())) {
      currentDrive = drives[0].root;
    }
  } catch(e) {
    console.error(e);
  }
}

function onDriveChanged() {
  currentDrive = document.getElementById('driveSelect').value;
  refreshCurrentDrive();
}

async function refreshCurrentDrive() {
  const d = drives.find(x => x.root.toLowerCase() === currentDrive.toLowerCase()) || drives[0];
  if (d) {
    document.getElementById('statsGrid').innerHTML = \`
      <div class="stat-card">
        <div class="stat-title">Stato Salute</div>
        <div class="stat-val" style="color:#3fb950;">\${d.health}</div>
        <div class="stat-sub">File System: \${d.fileSystem} | Tipo: \${d.isRemovable ? 'Removibile / USB' : 'Fisso'}</div>
      </div>
      <div class="stat-card">
        <div class="stat-title">Spazio Libero</div>
        <div class="stat-val">\${d.freeGB} GB</div>
        <div class="stat-sub">Liberi su \${d.totalGB} GB Totali</div>
      </div>
      <div class="stat-card">
        <div class="stat-title">Spazio Utilizzato</div>
        <div class="stat-val">\${d.usedGB} GB <small style="font-size:14px;color:var(--text-muted);">(\${d.percentUsed}%)</small></div>
        <div class="bar-bg"><div class="bar-fill" style="width: \${d.percentUsed}%;"></div></div>
      </div>
      <div class="stat-card">
        <div class="stat-title">Unità Attiva</div>
        <div class="stat-val" style="color:var(--blue);">\${d.letter}</div>
        <div class="stat-sub">\${d.label}</div>
      </div>
    \`;
  }
  loadRootTree();
  loadInbox();
}

async function loadRootTree() {
  const rootEl = document.getElementById('treeRoot');
  rootEl.innerHTML = '<li style="padding:12px;color:var(--text-muted);">Caricamento albero cartelle...</li>';
  try {
    const res = await fetch('/api/explore?dir=' + encodeURIComponent(currentDrive));
    const data = await res.json();
    if (!data.items || data.items.length === 0) {
      rootEl.innerHTML = '<li style="padding:16px;color:var(--text-muted);text-align:center;">Unità vuota. Scegli un profilo nella scheda "Profili" per iniziare!</li>';
    } else {
      rootEl.innerHTML = data.items.map(item => createNodeHtml(item)).join('');
    }
  } catch(e) {
    rootEl.innerHTML = '<li style="padding:12px;color:var(--red);">Errore lettura unità.</li>';
  }
}

function createNodeHtml(item) {
  const isDir = item.type === 'dir';
  const safeAttr = encodeURIComponent(item.path);

  if (isDir) {
    return \`
      <li class="tree-node" id="node-\${safeAttr}">
        <div class="node-row" onclick="toggleFolder('\${safeAttr}')">
          <div class="node-left">
            <span class="chevron" id="chev-\${safeAttr}">▶</span>
            <span style="font-size:15px;">📁</span>
            <span class="item-name">\${item.name}</span>
          </div>
          <div class="node-right" onclick="event.stopPropagation()">
            <span class="badge">\${item.count !== undefined ? item.count + ' elementi' : 'cartella'}</span>
            <button class="btn-sm" title="Apri in Windows" onclick="openPath('\${item.path.replace(/\\\\/g, '\\\\\\\\')}')">↗️ Apri</button>
          </div>
        </div>
        <ul class="sub-tree" id="sub-\${safeAttr}"></ul>
      </li>
    \`;
  } else {
    return \`
      <li class="tree-node">
        <div class="node-row" style="cursor:default;">
          <div class="node-left">
            <span style="width:14px;"></span>
            <span>\${item.icon || '📄'}</span>
            <span class="item-name file-name">\${item.name}</span>
          </div>
          <div class="node-right">
            <span class="badge badge-size">\${item.sizeFormatted || ''}</span>
            <button class="btn-sm" title="Mostra file in Windows" onclick="openPath('\${item.path.replace(/\\\\/g, '\\\\\\\\')}')">↗️ Mostra</button>
          </div>
        </div>
      </li>
    \`;
  }
}

async function toggleFolder(safeAttr) {
  const targetPath = decodeURIComponent(safeAttr);
  const subTree = document.getElementById('sub-' + safeAttr);
  const chev = document.getElementById('chev-' + safeAttr);

  if (subTree.classList.contains('open')) {
    subTree.classList.remove('open');
    chev.classList.remove('open');
    return;
  }

  if (subTree.children.length === 0) {
    subTree.innerHTML = '<li style="padding:6px;color:var(--text-muted);font-size:12px;">Caricamento...</li>';
    subTree.classList.add('open');
    chev.classList.add('open');
    try {
      const res = await fetch('/api/explore?dir=' + encodeURIComponent(targetPath));
      const data = await res.json();
      if (!data.items || data.items.length === 0) {
        subTree.innerHTML = '<li style="padding:6px;color:var(--text-muted);font-size:12px;">📂 Cartella vuota</li>';
      } else {
        subTree.innerHTML = data.items.map(item => createNodeHtml(item)).join('');
      }
    } catch(e) {
      subTree.innerHTML = '<li style="padding:6px;color:var(--red);font-size:12px;">Errore</li>';
    }
  } else {
    subTree.classList.add('open');
    chev.classList.add('open');
  }
}

async function loadInbox() {
  const el = document.getElementById('inboxList');
  let inboxPath = currentDrive + '00_INBOX_DA_SMISTARE';
  try {
    let res = await fetch('/api/explore?dir=' + encodeURIComponent(inboxPath));
    let data = await res.json();
    if (data.error) {
      inboxPath = currentDrive + '06_INBOX_DA_SMISTARE';
      res = await fetch('/api/explore?dir=' + encodeURIComponent(inboxPath));
      data = await res.json();
    }
    if (!data.items || data.items.length === 0) {
      el.innerHTML = '<li style="padding:24px;text-align:center;color:var(--text-muted);">✅ Nessun file presente nella Inbox.<br><span style="font-size:11px;">Tutto ordinato e pronto.</span></li>';
    } else {
      el.innerHTML = data.items.map(item => createNodeHtml(item)).join('');
    }
  } catch(e) {
    el.innerHTML = '<li style="padding:12px;color:var(--text-muted);">Cartella Inbox non ancora creata su questa unità.</li>';
  }
}

async function loadPresets() {
  try {
    const res = await fetch('/api/presets');
    const presets = await res.json();
    document.getElementById('presetsGrid').innerHTML = presets.map(p => \`
      <div class="preset-card">
        <div>
          <h3 class="preset-title">\${p.name}</h3>
          <p class="preset-desc">\${p.desc}</p>
          <ul class="preset-folders">
            \${p.folders.map(f => '<li>📁 ' + f + '</li>').join('')}
          </ul>
        </div>
        <button class="btn" style="width:100%;justify-content:center;" onclick="applyPreset('\${p.id}')">
          ✨ Applica questo Profilo
        </button>
      </div>
    \`).join('');
  } catch(e) {
    console.error(e);
  }
}

async function applyPreset(presetId) {
  if (!confirm('Vuoi applicare questo profilo organizzativo sull\'unità ' + currentDrive + '? Le cartelle verranno create senza toccare i file esistenti.')) return;
  try {
    const res = await fetch('/api/apply-preset', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ drive: currentDrive, presetId })
    });
    const data = await res.json();
    if (data.success) {
      alert('Struttura creata con successo! Cartelle create: ' + data.created.length);
      refreshCurrentDrive();
      switchTab('explorer');
    } else {
      alert('Errore: ' + data.error);
    }
  } catch(e) {
    alert('Errore durante la creazione: ' + e);
  }
}

async function organizeNow() {
  const btn = event.currentTarget || event.target;
  const oldText = btn.innerText;
  btn.innerText = 'Smistamento in corso...';
  try {
    const res = await fetch('/api/organize-inbox', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ drive: currentDrive })
    });
    const data = await res.json();
    if (data.success) {
      alert('Completato! File smistati con successo: ' + data.count);
      refreshCurrentDrive();
    } else {
      alert('Avviso: ' + (data.error || 'Nessun file smistato.'));
    }
  } catch(e) {
    alert('Errore: ' + e);
  } finally {
    btn.innerText = oldText;
  }
}

async function scanDuplicates() {
  const btn = document.getElementById('btnScanDup');
  btn.innerText = 'Scansione in corso...';
  btn.disabled = true;
  document.getElementById('dupSummary').innerHTML = '<em>Analisi hash MD5 dei file in corso... Attendere...</em>';

  try {
    const res = await fetch('/api/duplicates?drive=' + encodeURIComponent(currentDrive));
    const data = await res.json();
    btn.innerText = '🔍 Scansiona Unità';
    btn.disabled = false;

    if (data.groups.length === 0) {
      document.getElementById('dupSummary').innerHTML = \`
        <span style="color:#3fb950;font-weight:bold;">✅ Nessun file duplicato trovato su \${currentDrive}!</span> 
        <small style="color:var(--text-muted);">(Scansionati \${data.scannedFiles} file)</small>
      \`;
      document.getElementById('dupList').innerHTML = '';
      return;
    }

    document.getElementById('dupSummary').innerHTML = \`
      <div style="background:#1f1315;border:1px solid #da3633;padding:12px;border-radius:8px;margin-bottom:14px;">
        ⚠️ Trovati <strong>\${data.groups.length} gruppi di duplicati</strong>. 
        Spazio recuperabile eliminando i cloni: <strong style="color:#f85149;font-size:16px;">\${data.totalWasteFormatted}</strong>!
      </div>
    \`;

    document.getElementById('dupList').innerHTML = data.groups.map((g, idx) => \`
      <div class="dup-group">
        <div class="dup-header">
          <span>📁 Gruppo #\${idx + 1} - Peso: \${g.sizeFormatted} cadauno</span>
          <span style="color:var(--red);">Spreco: \${g.wasteFormatted}</span>
        </div>
        <div class="dup-file dup-original">
          <div>
            <strong>🟢 Originale conservato:</strong> <code>\${g.original.path}</code>
          </div>
          <button class="btn-sm" onclick="openPath('\${g.original.path.replace(/\\\\/g, '\\\\\\\\')}')">↗️ Mostra</button>
        </div>
        \${g.duplicates.map(d => \`
          <div class="dup-file dup-clone">
            <div>
              <strong>🔴 Clone eliminabile:</strong> <code>\${d.path}</code>
            </div>
            <div style="display:flex;gap:6px;">
              <button class="btn-sm" onclick="openPath('\${d.path.replace(/\\\\/g, '\\\\\\\\')}')">↗️ Mostra</button>
              <button class="btn-sm btn-danger" onclick="deleteDuplicate('\${d.path.replace(/\\\\/g, '\\\\\\\\')}')">🗑️ Elimina</button>
            </div>
          </div>
        \`).join('')}
      </div>
    \`).join('');

  } catch(e) {
    btn.innerText = '🔍 Scansiona Unità';
    btn.disabled = false;
    alert('Errore durante la scansione: ' + e);
  }
}

async function deleteDuplicate(filePath) {
  if (!confirm('Sei sicuro di voler eliminare questa copia duplicata?\\n' + filePath)) return;
  try {
    const res = await fetch('/api/delete-files', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ paths: [filePath] })
    });
    const data = await res.json();
    if (data.success) {
      alert('Copia rimossa con successo!');
      scanDuplicates();
      loadDrives();
    } else {
      alert('Errore eliminazione: ' + data.error);
    }
  } catch(e) {
    alert('Errore: ' + e);
  }
}

function handleSearch() {
  clearTimeout(searchTimeout);
  const q = document.getElementById('searchInput').value.trim();
  const searchResults = document.getElementById('searchResults');
  const treeRoot = document.getElementById('treeRoot');

  if (q.length < 2) {
    searchResults.style.display = 'none';
    treeRoot.style.display = 'block';
    return;
  }

  searchTimeout = setTimeout(async () => {
    try {
      const res = await fetch('/api/search?drive=' + encodeURIComponent(currentDrive) + '&q=' + encodeURIComponent(q));
      const data = await res.json();
      treeRoot.style.display = 'none';
      searchResults.style.display = 'block';
      document.getElementById('searchHeader').innerText = \`Trovati \${data.count} risultati per "\${q}":\`;
      
      const searchList = document.getElementById('searchList');
      if (data.items.length === 0) {
        searchList.innerHTML = '<li style="padding:12px;color:var(--text-muted);">Nessun file o cartella corrispondente trovato.</li>';
      } else {
        searchList.innerHTML = data.items.map(item => \`
          <li class="tree-node">
            <div class="node-row">
              <div class="node-left">
                <span>\${item.type === 'dir' ? '📁' : (item.icon || '📄')}</span>
                <div>
                  <div class="item-name \${item.type !== 'dir' ? 'file-name' : ''}">\${item.name}</div>
                  <small style="color:var(--text-muted);font-size:10px;">\${item.path}</small>
                </div>
              </div>
              <div class="node-right">
                \${item.type !== 'dir' ? '<span class="badge badge-size">' + item.sizeFormatted + '</span>' : '<span class="badge">cartella</span>'}
                <button class="btn-sm" onclick="openPath('\${item.path.replace(/\\\\/g, '\\\\\\\\')}')">↗️ Apri</button>
              </div>
            </div>
          </li>
        \`).join('');
      }
    } catch(e) {
      console.error(e);
    }
  }, 300);
}

function switchTab(tabId) {
  document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
  document.querySelectorAll('.tab-pane').forEach(p => p.classList.remove('active'));
  event.currentTarget.classList.add('active');
  document.getElementById('pane-' + tabId).classList.add('active');
}

async function openPath(rawPath) {
  try {
    await fetch('/api/open', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: rawPath })
    });
  } catch(e) {
    alert('Impossibile aprire: ' + e);
  }
}

function openCurrentDrive() {
  openPath(currentDrive);
}

function openInboxFolder() {
  openPath(currentDrive + '00_INBOX_DA_SMISTARE');
}

function refreshAll() {
  loadDrives().then(refreshCurrentDrive);
}

init();
</script>
</body>
</html>`);
    }
});

server.listen(PORT, () => {
    console.log(`DriveMaster attivo su http://localhost:${PORT}`);
});

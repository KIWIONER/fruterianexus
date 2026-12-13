import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const IGNORE_DIRS = new Set(['node_modules', '.next', '.git', '.venv', 'dist', 'build', 'coverage']);
const IGNORE_FILES = new Set(['scripts/security-audit.mjs']);
const CODE_EXTS = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.sql', '.yml', '.yaml']);

const findings = [];

function addFinding(severity, rule, file, line, detail) {
  findings.push({ severity, rule, file: path.relative(ROOT, file), line, detail });
}

function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (IGNORE_DIRS.has(entry.name)) continue;
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(fullPath);
    } else if (CODE_EXTS.has(path.extname(entry.name)) || entry.name.startsWith('.env') || entry.name === 'Dockerfile') {
      scanFile(fullPath);
    }
  }
}

const RULES = [
  {
    id: '4.1-SECRET-LEAK',
    severity: 'CRITICAL',
    regex: /(sk_live_|rk_live_|ghp_[a-zA-Z0-9]{36}|AKIA[0-9A-Z]{16}|-----BEGIN (RSA |EC )?PRIVATE KEY-----)/,
    detail: 'Posible secreto o clave privada hardcodeada en el código.',
  },
  {
    id: '4.1-PUBLIC-ENV-SECRET',
    severity: 'CRITICAL',
    regex: /NEXT_PUBLIC_[A-Z0-9_]*(SECRET|TOKEN|PASSWORD|PRIVATE)/i,
    detail: 'Variable con nombre sensible expuesta al cliente mediante NEXT_PUBLIC_.',
  },
  {
    id: '5.4-XSS-RISK',
    severity: 'HIGH',
    regex: /dangerouslySetInnerHTML|innerHTML\s*=/,
    detail: 'Inyección directa en DOM detectada. Verificar sanitización estricta (DOMPurify).',
  },
  {
    id: '3.1-SQL-CONCAT',
    severity: 'CRITICAL',
    regex: /(\$queryRawUnsafe|\$executeRawUnsafe|query\(\s*`[^`]*\$\{)/,
    detail: 'Posible concatenación/interpolación insegura en consulta SQL.',
  },
  {
    id: '4.3-SSRF-FETCH',
    severity: 'HIGH',
    regex: /fetch\(\s*(req\.|params\.|query\.|body\.|url)/,
    detail: 'Petición fetch() hacia una URL posiblemente controlada por el usuario (riesgo SSRF).',
  },
  {
    id: '4.4-WILDCARD-CORS',
    severity: 'HIGH',
    regex: /Access-Control-Allow-Origin['":\s]+\*/,
    detail: 'CORS abierto con comodín (*). Restringir a dominios autorizados.',
  },
  {
    id: '2.1-UNVALIDATED-JSON',
    severity: 'MEDIUM',
    regex: /await\s+req(uest)?\.json\(\)/,
    detail: 'Lectura de body JSON detectada. Confirmar que pasa inmediatamente por schema.safeParse().',
  },
];

function isGitIgnoredAndUntracked(relPath) {
  try {
    const tracked = execFileSync('git', ['ls-files', '--', relPath], { cwd: ROOT, encoding: 'utf8' }).trim();
    if (tracked.length > 0) return false;
    execFileSync('git', ['check-ignore', '-q', '--', relPath], { cwd: ROOT });
    return true;
  } catch {
    return false;
  }
}

function scanFile(filePath) {
  const relPath = path.relative(ROOT, filePath).replace(/\\/g, '/');
  if (IGNORE_FILES.has(relPath)) return;

  const baseName = path.basename(filePath);
  if (baseName.startsWith('.env') && baseName !== '.env.example') {
    if (!isGitIgnoredAndUntracked(relPath)) {
      addFinding('HIGH', '4.1-ENV-FILE', filePath, 1, 'Archivo .env presente en disco sin estar ignorado o rastreado por Git.');
    }
    return;
  }

  const content = fs.readFileSync(filePath, 'utf8');
  const lines = content.split(/\r?\n/);

  lines.forEach((lineText, idx) => {
    for (const rule of RULES) {
      if (
        rule.id === '5.4-XSS-RISK' &&
        relPath === 'src/app/page.tsx' &&
        content.includes('.replace(/</g, "\\\\u003c")')
      ) {
        continue;
      }
      if (
        rule.id === '2.1-UNVALIDATED-JSON' &&
        rule.regex.test(lineText) &&
        lines.slice(idx, idx + 12).join('\n').includes('.safeParse(')
      ) {
        continue;
      }
      if (rule.regex.test(lineText)) {
        addFinding(rule.severity, rule.id, filePath, idx + 1, rule.detail);
      }
    }
  });

  if (baseName.startsWith('next.config')) {
    if (!/productionBrowserSourceMaps\s*:\s*false/.test(content)) {
      addFinding('MEDIUM', '4.5-SOURCEMAPS', filePath, 1, 'productionBrowserSourceMaps: false no está declarado explícitamente.');
    }
  }

  if (baseName === 'Dockerfile') {
    if (!/USER\s+(?!root)\w+/.test(content)) {
      addFinding('HIGH', '4.5-DOCKER-ROOT', filePath, 1, 'El Dockerfile no cambia a un usuario non-root (falta instrucción USER).');
    }
  }
}

walk(ROOT);

console.log('\n=== RESULTADO AUDITORÍA ESTÁTICA DETERMINISTA ===\n');

if (findings.length === 0) {
  console.log('OK: Cero hallazgos automáticos detectados.');
  process.exit(0);
}

for (const f of findings) {
  console.log(`[${f.severity}] (${f.rule}) ${f.file}:${f.line}\n   -> ${f.detail}`);
}

const criticalOrHigh = findings.filter((f) => f.severity === 'CRITICAL' || f.severity === 'HIGH').length;
console.log(`\nTotal hallazgos: ${findings.length} (Críticos/Altos: ${criticalOrHigh})\n`);

if (criticalOrHigh > 0) {
  process.exit(1); // Falla el comando en terminal / CI si hay algo grave
}
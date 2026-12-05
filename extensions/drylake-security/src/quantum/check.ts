import { type Finding, type Severity, gradeForScore, lowerSeverity, scoreFindings } from "../core/findings";
import { gitIgnored } from "../vibe/check";

/**
 * Quantum-Safe Crypto Check: finds cryptography a large quantum computer breaks (RSA, elliptic curves,
 * Diffie-Hellman) plus crypto that is already broken today (short RSA keys, DES/RC4, ECB, MD5/SHA-1, old TLS).
 * Pure: takes file paths + text, returns findings and an algorithm inventory.
 */

export type QuantumFile = { path: string; text: string };
export type Family = "quantum" | "weak" | "pq";
export type InventoryRow = { algorithm: string; family: Family; uses: number; files: number };
export type QuantumResult = { score: number; grade: string; verdict: string; findings: Finding[]; inventory: InventoryRow[]; checked: string[] };

type Rule = {
  id: string;
  algorithm: string;
  family: Family;
  severity: Severity;
  re: RegExp;
  title: string;
  message: string;
  fix: string;
  /** Only run on paths matching this. */
  paths?: RegExp;
};

const HNDL = "Anything encrypted with it today can be recorded now and decrypted once a large quantum computer exists (\"harvest now, decrypt later\").";
const SIG = "Shor's algorithm breaks these signatures on a large quantum computer, so an attacker could forge them. Past data stays safe, but long-lived keys, certificates and firmware signatures need a migration plan.";
const DEADLINE = "NIST plans to deprecate RSA and elliptic-curve cryptography in 2030 and disallow it in 2035.";

const CODE = /\.(?:[cm]?[jt]sx?|py|go|java|kts?|scala|cs|rs|c|cc|cpp|cxx|h|hpp|rb|php|swift|dart|ex|exs)$/i;
const CONFIG = /\.(?:conf|cnf|ya?ml|toml|json|ini|properties|tf)$|(?:^|\/)(?:nginx|httpd|apache2?|haproxy|Caddyfile)[^/]*$/i;
const KEYFILE = /\.(?:pem|key|p8)$|(?:^|\/)(?:id_rsa|id_dsa|id_ecdsa|id_ed25519|authorized_keys)$/i;
const TEST = /(?:^|\/)(?:tests?|__tests__|spec|specs|fixtures?|testdata|examples?)\/|\.(?:test|spec)\.[a-z]+$|_test\.(?:go|py)$|(?:^|\/)test_[^/]+\.py$/i;

export const RULES: Rule[] = [
  // ── broken today ──────────────────────────────────
  {
    id: "quantum.rsa-short-key", algorithm: "RSA (short key)", family: "weak", severity: "critical",
    re: /\bmodulusLength\s*:\s*(?:512|768|1024)\b|\bkey_size\s*=\s*(?:512|768|1024)\b|\brsa\.GenerateKey\([^,()]+,\s*(?:512|768|1024)\s*\)|\.initialize\(\s*(?:512|768|1024)\s*[,)]|\bRSA_generate_key(?:_ex)?\([^,()]*,\s*(?:512|768|1024)\b|\bRSACryptoServiceProvider\(\s*(?:512|768|1024)\s*\)|\bnewkeys\(\s*(?:512|768|1024)\s*\)|\bRSA\.generate\(\s*(?:512|768|1024)\b|\brsa\.generateKeyPair\(\s*\{\s*bits\s*:\s*(?:512|768|1024)\b|\bOpenSSL::PKey::RSA\.(?:new|generate)\(\s*(?:512|768|1024)\b/,
    title: "RSA key shorter than 2048 bits",
    message: "RSA keys of 1024 bits or less can already be broken without a quantum computer. This is a problem today, not in 2030.",
    fix: "Use at least 3072-bit RSA now, and plan the move to ML-KEM (FIPS 203) or ML-DSA (FIPS 204).",
  },
  {
    id: "quantum.private-key-file", algorithm: "Private key in repo", family: "weak", severity: "critical",
    re: /-----BEGIN (?:(RSA|EC|DSA|OPENSSH|ENCRYPTED) )?PRIVATE KEY-----/,
    title: "Private key committed to the repository",
    message: "A private key in the repo is readable by anyone with access to the code or its Git history, quantum computer or not.",
    fix: "Remove it from the repo and Git history, rotate the key, and load it from a secret store or environment variable.",
  },
  {
    id: "quantum.weak-cipher", algorithm: "DES / 3DES / RC4", family: "weak", severity: "high",
    re: /\bcreateCipheriv\(\s*["'`](?:des|des3|des-ede3?|des-ede3?-cbc|des-cbc|des-ecb|rc4|rc2|bf|bf-cbc|blowfish)["'`]|\bCipher\.getInstance\(\s*"(?:DES|DESede|TripleDES|RC4|RC2|ARCFOUR|Blowfish)\b|\b(?:DES|DES3|ARC4|ARC2|Blowfish)\.new\(|\balgorithms\.(?:TripleDES|ARC4|Blowfish|CAST5|IDEA)\(|"crypto\/(?:des|rc4)"|\bdes\.NewTripleDESCipher\(|\brc4\.NewCipher\(|\b(?:TripleDES|DES|RC2)\.Create\(|\b(?:DES|TripleDES|RC2)CryptoServiceProvider\b|\bEVP_(?:des|rc4|rc2|bf)_\w+\(|\bOpenSSL::Cipher\.new\(\s*["'](?:des|rc4|bf)/i,
    title: "Broken cipher (DES, 3DES, RC4 or Blowfish)",
    message: "These ciphers are already breakable or deprecated. Data encrypted with them is not safe today.",
    fix: "Use AES-256-GCM or ChaCha20-Poly1305.",
  },
  {
    id: "quantum.ecb", algorithm: "AES-ECB", family: "weak", severity: "high",
    re: /\bcreateCipheriv\(\s*["'`]aes-\d+-ecb["'`]|\bCipher\.getInstance\(\s*"AES(?:\/ECB\/[^"]*)?"\s*\)|\bAES\.MODE_ECB\b|\bmodes\.ECB\(\)|\bCipherMode\.ECB\b|\bEVP_aes_\d+_ecb\(/,
    title: "AES in ECB mode",
    message: "ECB encrypts identical blocks to identical output, so patterns in the data leak. (Java's plain \"AES\" defaults to ECB.)",
    fix: "Use AES-256-GCM with a random nonce per message.",
  },
  {
    id: "quantum.old-tls", algorithm: "SSL 3.0 / TLS 1.0 / 1.1", family: "weak", severity: "high",
    re: /\b(?:ssl_protocols|SSLProtocol)\b[^;\n]*(?:(?<![-!])\bTLSv1(?:\.1)?\b(?!\.[23])|(?<![-!])\bSSLv[23]\b)|\bminVersion\s*:\s*["'`]TLSv1(?:\.1)?["'`]|\bsecureProtocol\s*:\s*["'`](?:TLSv1_(?:1_)?|SSLv[23]_)method["'`]|\bssl\.PROTOCOL_(?:TLSv1(?:_1)?|SSLv[23])\b|\bMinVersion\s*:\s*tls\.Version(?:TLS1[01]|SSL30)\b|\bSslProtocols\.(?:Tls(?:11)?|Ssl[23])\b|\bSSLContext\.getInstance\(\s*"(?:SSLv3|TLSv1(?:\.1)?)"/,
    title: "SSL 3.0 or TLS 1.0/1.1 allowed",
    message: "SSL 2.0/3.0 are broken (POODLE), and TLS 1.0 and 1.1 are deprecated (RFC 8996) with known attacks.",
    fix: "Require TLS 1.2 at minimum, ideally TLS 1.3, which also supports hybrid post-quantum key exchange.",
  },
  {
    id: "quantum.weak-hash", algorithm: "MD5 / SHA-1", family: "weak", severity: "low",
    re: /\bcreateHash\(\s*["'`](?:md5|sha1)["'`]|\bhashlib\.(?:md5|sha1)\((?![^)]*usedforsecurity\s*=\s*False)|\bMessageDigest\.getInstance\(\s*"(?:MD5|SHA-?1)"|"crypto\/(?:md5|sha1)"|\b(?:MD5|SHA1)\.Create\(|\b(?:MD5|SHA1)CryptoServiceProvider\b|\bSHA1Managed\b|\bDigest::(?:MD5|SHA1)\b|\bEVP_(?:md5|sha1)\(/,
    title: "MD5 or SHA-1 hash",
    message: "MD5 and SHA-1 have practical collision attacks. Fine for checksums and cache keys; not for passwords, signatures, tokens or integrity checks.",
    fix: "Use SHA-256 or SHA-3 (and Argon2id or bcrypt for passwords).",
  },

  // ── quantum-vulnerable: key exchange and encryption (harvest now, decrypt later) ──
  {
    id: "quantum.rsa", algorithm: "RSA", family: "quantum", severity: "high",
    re: /\bgenerateKeyPair(?:Sync)?\(\s*["'`]rsa(?:-pss)?["'`]|\bname\s*:\s*["'`]RSA-OAEP["'`]|\bcrypto\.(?:publicEncrypt|privateDecrypt)\(|\b(?:publicEncrypt|privateDecrypt)\(\s*\{|\bnew\s+NodeRSA\b|["'`]node-rsa["'`]|\bpki\.rsa\.|\brsa\.generate_private_key\(|\bRSA\.(?:generate|import_key|importKey)\(|\bPKCS1_OAEP\b|^\s*import\s+rsa\b|\brsa\.newkeys\(|from\s+cryptography\.hazmat\.primitives\.asymmetric\s+import\s+[^\n]*\brsa\b|\bKeyPairGenerator\.getInstance\(\s*"RSA"|\bCipher\.getInstance\(\s*"RSA\b|"crypto\/rsa"|\brsa\.(?:GenerateKey|EncryptOAEP|EncryptPKCS1v15|DecryptOAEP)\(|\bRSA\.Create\(|\bRSACryptoServiceProvider\b|\bRSA(?:Cng|OpenSsl)\b|\buse\s+rsa::|\bRsaPrivateKey::new\(|\bRSA_generate_key(?:_ex)?\(|\bEVP_PKEY_RSA\b|\bRSA_public_encrypt\(|#include\s*<openssl\/rsa\.h>|\bOpenSSL::PKey::RSA\b|\bOPENSSL_KEYTYPE_RSA\b|\bopenssl_public_encrypt\(/m,
    title: "RSA encryption or key generation",
    message: `RSA is broken by Shor's algorithm on a large quantum computer. ${HNDL}`,
    fix: "Inventory where this key protects data. For key exchange and encryption, plan a move to ML-KEM (FIPS 203), usually as a hybrid with X25519.",
  },
  {
    id: "quantum.key-exchange", algorithm: "ECDH / Diffie-Hellman", family: "quantum", severity: "high",
    re: /\bcreateECDH\(|\bcreateDiffieHellman(?:Group)?\(|\bgetDiffieHellman\(|\bgenerateKeyPair(?:Sync)?\(\s*["'`](?:x25519|x448|dh)["'`]|\bname\s*:\s*["'`](?:ECDH|X25519|X448)["'`]|\bdiffieHellman\(\s*\{|\bKeyAgreement\.getInstance\(|\bKeyPairGenerator\.getInstance\(\s*"(?:DH|DiffieHellman|XDH|X25519|X448)"|"crypto\/ecdh"|\becdh\.(?:P256|P384|P521|X25519)\(\)|"golang\.org\/x\/crypto\/curve25519"|\bX25519PrivateKey\b|\bec\.ECDH\(\)|\bdh\.generate_parameters\(|\bECDiffieHellman(?:Cng|OpenSsl)?\b|\bx25519[-_]dalek\b|\bnacl\.box\b|\bsodium_crypto_box\w*\(|\bcrypto_box_\w+\(|\bcrypto_kx_\w+\(|\bEVP_PKEY_(?:X25519|X448|DH)\b|\bDH_new\(|\bECDH_compute_key\(|\bssl_ecdh_curve\b|\becdhCurve\s*:/,
    title: "Quantum-vulnerable key exchange (ECDH / Diffie-Hellman)",
    message: `Elliptic-curve and classic Diffie-Hellman key exchange are broken by Shor's algorithm. ${HNDL}`,
    fix: "Plan a move to ML-KEM (FIPS 203). For TLS, enable hybrid X25519MLKEM768 key exchange (OpenSSL 3.5+, Go 1.24+, recent browsers).",
  },

  // ── quantum-vulnerable: signatures ────────────────
  {
    id: "quantum.ecc-signature", algorithm: "ECDSA / EdDSA / DSA", family: "quantum", severity: "medium",
    re: /\bname\s*:\s*["'`](?:ECDSA|Ed25519|Ed448)["'`]|\bgenerateKeyPair(?:Sync)?\(\s*["'`](?:ec|ed25519|ed448|dsa)["'`]|"crypto\/(?:ecdsa|ed25519|dsa|elliptic)"|\becdsa\.(?:GenerateKey|Sign|SignASN1)\(|\bed25519\.(?:GenerateKey|Sign)\(|\bKeyPairGenerator\.getInstance\(\s*"(?:EC|DSA|Ed25519|Ed448|EdDSA)"|\bSignature\.getInstance\(\s*"(?:\w*withECDSA|\w*withDSA|Ed25519|Ed448|EdDSA)"|\bec\.generate_private_key\(|\bEd(?:25519|448)PrivateKey\b|\bdsa\.generate_private_key\(|from\s+cryptography\.hazmat\.primitives\.asymmetric\s+import\s+[^\n]*\b(?:ec|ed25519|ed448|dsa)\b|\bECC\.generate\(|\bDSA\.generate\(|^\s*(?:import|from)\s+ecdsa\b|\bSigningKey\.generate\(|\bnew\s+(?:EC|ec|EdDSA|eddsa)\(\s*["'`](?:secp256k1|p256|p384|p521|ed25519|curve25519)["'`]|["'`]elliptic["'`]|["'`]@noble\/(?:curves|secp256k1|ed25519)[^"'`]*["'`]|\bnacl\.sign\b|\bsodium_crypto_sign\w*\(|\bcrypto_sign_\w+\(|\bECDsa(?:Cng|OpenSsl)?\b|\bed25519[-_]dalek\b|\b(?:p256|p384|k256)::ecdsa\b|\bring::signature::(?:ECDSA_|ED25519)|\bEC_KEY_new_by_curve_name\(|\bEVP_PKEY_(?:EC|ED25519|ED448)\b|\bOpenSSL::PKey::EC\b|\bOPENSSL_KEYTYPE_EC\b/m,
    title: "Quantum-vulnerable signature (ECDSA, Ed25519 or DSA)",
    message: SIG,
    fix: "Plan a move to ML-DSA (FIPS 204) or SLH-DSA (FIPS 205) for long-lived keys, code signing and certificates.",
  },
  {
    id: "quantum.rsa-signature", algorithm: "RSA signatures", family: "quantum", severity: "medium",
    re: /\bname\s*:\s*["'`](?:RSASSA-PKCS1-v1_5|RSA-PSS)["'`]|\bSignature\.getInstance\(\s*"\w*withRSA(?:\/PSS|andMGF1)?"|\brsa\.Sign(?:PSS|PKCS1v15)\(|\bpkcs1_15\.new\(|\bpss\.new\(|\bRSA_sign\(|\bopenssl_sign\(/,
    title: "Quantum-vulnerable RSA signature",
    message: SIG,
    fix: "Plan a move to ML-DSA (FIPS 204) or SLH-DSA (FIPS 205).",
  },
  {
    id: "quantum.jwt", algorithm: "JWT RS/ES/PS/EdDSA", family: "quantum", severity: "medium",
    re: /\balgorithms?\s*[:=]\s*\[?\s*["'`](?:RS|ES|PS)(?:256|384|512)["'`]|\balg\s*[:=]\s*["'`](?:RS|ES|PS)(?:256|384|512)["'`]|\bSigningMethod(?:RS|ES|PS)(?:256|384|512)\b|\bSignatureAlgorithm\.(?:RS|ES|PS)(?:256|384|512)\b|\bAlgorithm\.(?:RSA|ECDSA)(?:256|384|512)\(|\bJWSAlgorithm\.(?:RS|ES|PS)(?:256|384|512)\b|["'`]alg["'`]\s*:\s*["'`](?:RS|ES|PS)(?:256|384|512)["'`]/,
    title: "JWT signed with RSA or ECDSA",
    message: `RS256, ES256 and PS256 tokens rely on RSA or elliptic curves. ${SIG}`,
    fix: "Keep token lifetimes short and track post-quantum JOSE algorithms (ML-DSA drafts at the IETF). Rotating keys regularly limits the damage.",
  },
  {
    id: "quantum.ssh-key", algorithm: "SSH keys", family: "quantum", severity: "low",
    re: /^(?:ssh-rsa|ssh-dss|ecdsa-sha2-nistp\d+|ssh-ed25519) AAAA/m,
    paths: KEYFILE,
    title: "Quantum-vulnerable SSH key",
    message: "RSA, ECDSA and Ed25519 SSH keys rely on math a large quantum computer breaks.",
    fix: "OpenSSH 9.0+ already uses a hybrid post-quantum key exchange by default (sntrup761x25519, and mlkem768x25519 since 9.9). Keep servers and clients updated.",
  },

  // ── already post-quantum (good) ──────────────────
  {
    id: "quantum.pq-in-use", algorithm: "Post-quantum (ML-KEM / ML-DSA / SLH-DSA)", family: "pq", severity: "info",
    re: /\bml[-_]?kem(?:[-_]?(?:512|768|1024))?\b|\bkyber(?:512|768|1024)\b|\bml[-_]?dsa(?:[-_]?(?:44|65|87))?\b|\bdilithium[2-5]?\b|\bslh[-_]?dsa\b|\bsphincs\+?|\bfalcon[-_]?(?:512|1024)\b|\bx25519mlkem768\b|\bx25519kyber768\b|@noble\/post-quantum|\bliboqs\b|\boqs\.(?:KeyEncapsulation|Signature)\b|"crypto\/mlkem"/i,
    title: "Post-quantum cryptography in use",
    message: "This uses a NIST post-quantum algorithm. Nice work.",
    fix: "No action needed. Make sure it is used in hybrid mode with a classical algorithm where the standard recommends it.",
  },
];

/** Comment-only lines are documentation, not crypto. Keep C `#include` and shebang-free code lines. */
function isComment(line: string) {
  const t = line.trimStart();
  return t.startsWith("//") || t.startsWith("/*") || t.startsWith("* ") || t === "*" || t.startsWith("<!--") || t.startsWith("--") && !t.startsWith("-----") || t.startsWith("#") && !/^#\s*(?:include|import)\b/.test(t) || t.startsWith(";");
}

function applies(rule: Rule, path: string) {
  if (rule.paths) return rule.paths.test(path);
  if (rule.id === "quantum.private-key-file") return CODE.test(path) || CONFIG.test(path) || KEYFILE.test(path);
  if (rule.id === "quantum.old-tls" || rule.id === "quantum.key-exchange" || rule.id === "quantum.jwt") return CODE.test(path) || CONFIG.test(path);
  return CODE.test(path);
}

export function isQuantumCandidate(path: string) {
  return path === ".gitignore" || CODE.test(path) || CONFIG.test(path) || KEYFILE.test(path);
}

/** True when the file or any folder above it is git-ignored by the root .gitignore. */
function ignoredByGit(path: string, gitignore: string | undefined) {
  if (!gitignore) return false;
  const parts = path.split("/");
  for (let i = 1; i <= parts.length; i++) if (gitIgnored(parts.slice(0, i).join("/"), gitignore)) return true;
  return false;
}

let seq = 0;

export function quantumCheck(files: QuantumFile[]): QuantumResult {
  seq = 0;
  const findings: Finding[] = [];
  const inv = new Map<string, { family: Family; uses: number; files: Set<string> }>();
  const gitignore = files.find((f) => f.path === ".gitignore")?.text;

  for (const file of files) {
    if (file.text.length > 600_000 || /(?:^|\/)(?:package-lock\.json|yarn\.lock|pnpm-lock\.yaml|Cargo\.lock|go\.sum)$/.test(file.path)) continue;
    const rules = RULES.filter((r) => applies(r, file.path));
    if (!rules.length) continue;
    const lines = file.text.split(/\r?\n/);
    const test = TEST.test(file.path);
    // One finding per rule per file (first line), with the number of places it appears.
    const hits = new Map<Rule, { line: number; count: number; evidence: string; sub?: string }>();
    const pq = RULES[RULES.length - 1];
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (line.length > 2000 || isComment(line)) continue;
      // A hybrid line like `ssl_ecdh_curve X25519MLKEM768:X25519` is already post-quantum.
      const hybrid = pq.re.test(line);
      for (const rule of rules) {
        if (hybrid && rule.family === "quantum") continue;
        const m = rule.re.exec(line);
        if (!m) continue;
        const h = hits.get(rule);
        if (h) h.count++;
        else hits.set(rule, { line: i + 1, count: 1, evidence: rule.id === "quantum.private-key-file" ? m[0] : line.trim().slice(0, 140), sub: m[1] });
      }
    }
    // A file that also uses ML-KEM is doing hybrid key exchange (e.g. X25519 + ML-KEM), which is the recommended setup.
    const hybridFile = [...hits.keys()].some((r) => r.family === "pq");
    for (const [rule, h] of hits) {
      const row = inv.get(rule.algorithm) ?? { family: rule.family, uses: 0, files: new Set<string>() };
      row.uses += h.count;
      row.files.add(file.path);
      inv.set(rule.algorithm, row);
      const keyFile = rule.id === "quantum.private-key-file";
      const localOnly = keyFile && ignoredByGit(file.path, gitignore);
      const hybrid = hybridFile && rule.id === "quantum.key-exchange";
      let severity = test && rule.severity !== "info" ? lowerSeverity(rule.severity) : rule.severity;
      if (localOnly) severity = "medium";
      if (keyFile && test) severity = "low";
      if (hybrid) severity = "info";
      const kind = h.sub && h.sub !== "ENCRYPTED" && h.sub !== "OPENSSH" ? `${h.sub} private key` : "Private key";
      const title = hybrid ? "Hybrid key exchange (classical + ML-KEM)"
        : !keyFile ? rule.title
        : localOnly ? `${kind} stored in the project folder (git-ignored)`
        : test ? `${kind} in test fixtures`
        : `${kind} committed to the repository`;
      const message = hybrid ? "This file pairs classical key exchange with ML-KEM, which is the recommended way to migrate. No action needed."
        : localOnly ? "Git ignores this file, so it is not pushed, but anyone or any AI agent with access to this folder can read the key."
        : keyFile && test ? "Looks like a test key. Fine if it is only used in tests; make sure it is never used in production."
        : test && rule.severity !== "info" ? `${rule.message} (Test code, so ranked lower.)` : rule.message;
      findings.push({
        id: `quantum:${rule.id}:${file.path}:${h.line}:${seq++}`,
        tab: "code",
        ruleId: rule.id,
        title: h.count > 1 ? `${title} (${h.count} places in this file)` : title,
        severity,
        category: "Quantum-Safe Check",
        message,
        fix: rule.fix,
        evidence: h.evidence,
        cwe: rule.family === "pq" ? undefined : rule.id === "quantum.private-key-file" ? "CWE-798" : "CWE-327",
        file: file.path,
        line: h.line,
        fixable: rule.family !== "pq" && !hybrid,
        meta: { algorithm: rule.algorithm, family: rule.family, count: h.count },
      });
    }
  }

  const order: Record<Severity, number> = { critical: 0, high: 1, medium: 2, low: 3, info: 4 };
  findings.sort((a, b) => order[a.severity] - order[b.severity] || (a.file ?? "").localeCompare(b.file ?? "") || (a.line ?? 0) - (b.line ?? 0));
  const famOrder: Record<Family, number> = { weak: 0, quantum: 1, pq: 2 };
  const inventory = [...inv.entries()]
    .map(([algorithm, r]) => ({ algorithm, family: r.family, uses: r.uses, files: r.files.size }))
    .sort((a, b) => famOrder[a.family] - famOrder[b.family] || b.uses - a.uses);

  const score = scoreFindings(findings);
  const has = (s: Severity) => findings.some((f) => f.severity === s);
  const quantum = findings.some((f) => f.meta?.family === "quantum" && f.severity !== "low");
  const verdict = has("critical") ? "Broken today: fix before anything else"
    : findings.some((f) => f.severity === "high" && f.meta?.family === "quantum") ? "Exposed to harvest-now, decrypt-later"
    : has("high") ? "Weak crypto in use"
    : quantum ? "Signatures need a post-quantum plan"
    : "Quantum-ready";
  return {
    score,
    grade: gradeForScore(score),
    verdict,
    findings,
    inventory,
    checked: ["RSA", "Elliptic curves (ECDSA, ECDH, Ed25519, X25519)", "Diffie-Hellman", "DSA", "RSA/ECDSA JWTs", "SSH keys", "Short RSA keys", "Private keys in the repo", "DES, 3DES, RC4", "AES-ECB", "MD5, SHA-1", "TLS 1.0/1.1", "Post-quantum algorithms already in use"],
  };
}

export const QUANTUM_DEADLINE = DEADLINE;

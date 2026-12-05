import { describe, it } from "node:test";
import { expect } from "./expect";

import { quantumCheck } from "../quantum/check";

const ids = (files: Array<{ path: string; text: string }>) => quantumCheck(files).findings.map((f) => f.ruleId);

describe("quantum-safe crypto check", () => {
  it("finds RSA, ECDH and ECDSA across languages", () => {
    const cases: Array<[string, string, string]> = [
      ["src/keys.ts", `const { publicKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 4096 });`, "quantum.rsa"],
      ["src/web.ts", `await crypto.subtle.generateKey({ name: "RSA-OAEP", modulusLength: 3072 }, true, ["encrypt"]);`, "quantum.rsa"],
      ["app/crypto.py", `from cryptography.hazmat.primitives.asymmetric import rsa, padding`, "quantum.rsa"],
      ["Main.java", `KeyPairGenerator kpg = KeyPairGenerator.getInstance("RSA");`, "quantum.rsa"],
      ["main.go", `import "crypto/rsa"`, "quantum.rsa"],
      ["Svc.cs", `using var rsa = RSA.Create(3072);`, "quantum.rsa"],
      ["tls.c", `#include <openssl/rsa.h>`, "quantum.rsa"],
      ["src/kx.ts", `const alice = crypto.createECDH("prime256v1");`, "quantum.key-exchange"],
      ["kx.go", `priv, _ := ecdh.X25519().GenerateKey(rand.Reader)`, "quantum.key-exchange"],
      ["nginx.conf", `ssl_ecdh_curve X25519:prime256v1;`, "quantum.key-exchange"],
      ["sign.py", `key = ec.generate_private_key(ec.SECP256R1())`, "quantum.ecc-signature"],
      ["sign.go", `import "crypto/ecdsa"`, "quantum.ecc-signature"],
      ["Sig.java", `Signature s = Signature.getInstance("SHA256withECDSA");`, "quantum.ecc-signature"],
      ["Sig2.java", `Signature s = Signature.getInstance("SHA256withRSA");`, "quantum.rsa-signature"],
      ["src/auth.ts", `jwt.sign(payload, key, { algorithm: "RS256" });`, "quantum.jwt"],
    ];
    for (const [path, text, rule] of cases) expect(ids([{ path, text }])).toContain(rule);
  });

  it("flags crypto that is broken today as more urgent", () => {
    const r = quantumCheck([
      { path: "src/keys.ts", text: `generateKeyPairSync("rsa", { modulusLength: 1024 });` },
      { path: "src/old.ts", text: `const c = crypto.createCipheriv("des-ede3-cbc", key, iv);` },
      { path: "Enc.java", text: `Cipher c = Cipher.getInstance("AES");` },
      { path: "Gen.java", text: `KeyPairGenerator g = KeyPairGenerator.getInstance("RSA");\ng.initialize(1024);` },
      { path: "srv.py", text: `ctx = ssl.SSLContext(ssl.PROTOCOL_TLSv1)` },
      { path: "config/server.pem", text: "-----BEGIN RSA PRIVATE KEY-----\nMIIEow...\n-----END RSA PRIVATE KEY-----" },
    ]);
    const got = r.findings.map((f) => f.ruleId);
    for (const id of ["quantum.rsa-short-key", "quantum.weak-cipher", "quantum.ecb", "quantum.old-tls", "quantum.private-key-file"]) expect(got).toContain(id);
    expect(r.findings.find((f) => f.ruleId === "quantum.private-key-file")!.title).toContain("RSA private key");
    expect(r.findings.some((f) => f.ruleId === "quantum.rsa-short-key" && f.file === "Gen.java")).toBe(true);
    expect(r.verdict).toContain("Broken today");
    expect(r.score).toBeLessThan(50);
  });

  it("finds SSL 3.0 and old TLS across servers and languages, but not disabled ones", () => {
    const bad: Array<[string, string]> = [
      ["nginx.conf", "ssl_protocols SSLv3 TLSv1.2;"],
      ["httpd.conf", "SSLProtocol all SSLv3"],
      ["srv.py", "ctx = ssl.SSLContext(ssl.PROTOCOL_SSLv3)"],
      ["Tls.java", 'SSLContext c = SSLContext.getInstance("TLSv1");'],
      ["tls.go", "cfg := &tls.Config{MinVersion: tls.VersionSSL30}"],
      ["Srv.cs", "handler.SslProtocols = SslProtocols.Ssl3;"],
    ];
    for (const [path, text] of bad) expect(ids([{ path, text }])).toContain("quantum.old-tls");
    expect(ids([
      { path: "httpd.conf", text: "SSLProtocol all -SSLv3 -TLSv1 -TLSv1.1" },
      { path: "Tls.java", text: 'SSLContext c = SSLContext.getInstance("TLSv1.3");' },
    ])).toHaveLength(0);
  });

  it("ignores comments, safe TLS settings and MD5 marked not-for-security", () => {
    expect(quantumCheck([
      { path: "src/a.ts", text: `// we used to call crypto.createECDH("prime256v1") here` },
      { path: "srv.py", text: `# ssl.PROTOCOL_TLSv1 is gone\nh = hashlib.md5(data, usedforsecurity=False)` },
      { path: "nginx.conf", text: `ssl_protocols TLSv1.2 TLSv1.3;` },
      { path: "README.md", text: `We use RSA.Create() and ECDH.` },
    ]).findings).toHaveLength(0);
  });

  it("counts repeats once per file and builds an inventory", () => {
    const r = quantumCheck([
      { path: "src/a.ts", text: `crypto.publicEncrypt(k, a);\nx();\ncrypto.publicEncrypt(k, b);` },
      { path: "src/b.ts", text: `crypto.privateDecrypt(k, c);` },
    ]);
    expect(r.findings).toHaveLength(2);
    expect(r.findings[0].title).toContain("2 places");
    const rsa = r.inventory.find((i) => i.algorithm === "RSA")!;
    expect(rsa.uses).toBe(3);
    expect(rsa.files).toBe(2);
    expect(r.verdict).toContain("harvest-now");
  });

  it("recognises post-quantum and hybrid use and ranks test code lower", () => {
    const r = quantumCheck([
      { path: "src/pq.ts", text: `import { ml_kem768 } from "@noble/post-quantum/ml-kem";` },
      { path: "nginx.conf", text: `ssl_ecdh_curve X25519MLKEM768:X25519;` },
      { path: "test/keys.test.ts", text: `generateKeyPairSync("rsa", { modulusLength: 2048 });` },
    ]);
    expect(r.findings.filter((f) => f.ruleId === "quantum.key-exchange")).toHaveLength(0);
    expect(r.findings.some((f) => f.ruleId === "quantum.pq-in-use" && f.severity === "info")).toBe(true);
    expect(r.findings.find((f) => f.ruleId === "quantum.rsa")!.severity).toBe("medium");
    expect(r.inventory.some((i) => i.family === "pq")).toBe(true);
  });

  it("says when a private key is git-ignored instead of committed", () => {
    const r = quantumCheck([
      { path: ".gitignore", text: "/storage/\nnode_modules\n" },
      { path: "storage/handoff/access.json", text: '{"key":"-----BEGIN OPENSSH PRIVATE KEY-----\\nb3Blbn..."}' },
    ]);
    expect(r.findings).toHaveLength(1);
    expect(r.findings[0].severity).toBe("medium");
    expect(r.findings[0].title).toContain("git-ignored");
  });

  it("treats test-fixture keys as low and X25519 + ML-KEM files as hybrid", () => {
    const r = quantumCheck([
      { path: "tests/_support/rsa.key", text: "-----BEGIN RSA PRIVATE KEY-----\nMIIE..." },
      { path: "paramiko/kex_mlkem.py", text: "from cryptography.hazmat.primitives.asymmetric.x25519 import (\n    X25519PrivateKey,\n)\nfrom pqcrypto import ml_kem_768" },
    ]);
    const key = r.findings.find((f) => f.ruleId === "quantum.private-key-file")!;
    expect(key.severity).toBe("low");
    expect(key.title).toContain("test fixtures");
    const kx = r.findings.find((f) => f.ruleId === "quantum.key-exchange")!;
    expect(kx.severity).toBe("info");
    expect(kx.title).toContain("Hybrid");
  });

  it("calls a clean project quantum-ready", () => {
    const r = quantumCheck([{ path: "src/app.ts", text: `const h = crypto.createHash("sha256").update(x).digest("hex");\nconst c = crypto.createCipheriv("aes-256-gcm", key, iv);` }]);
    expect(r.findings).toHaveLength(0);
    expect(r.verdict).toBe("Quantum-ready");
    expect(r.score).toBe(100);
  });
});

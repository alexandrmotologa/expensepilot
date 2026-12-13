import net from "node:net";

const BLOCKED_EXACT_HOSTS = new Set([
  "localhost",
  "localhost.localdomain",
  "ip6-localhost",
  "ip6-loopback",
  "metadata.google.internal",
  "metadata",
]);

const BLOCKED_SUFFIXES = [".localhost", ".local", ".internal", ".home.arpa", ".lan"];

function isPrivateOrReservedIpv4(ip: string): boolean {
  const parts = ip.split(".").map((segment) => Number(segment));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0) return true;
  if (a === 10) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 192 && b === 0 && parts[2] === 0) return true;
  if (a === 198 && (b === 18 || b === 19)) return true;
  if (a >= 224) return true;
  return false;
}

function isPrivateOrReservedIpv6(rawIp: string): boolean {
  const normalized = rawIp.toLowerCase().split("%")[0];
  if (normalized === "::" || normalized === "::1") return true;
  if (normalized.startsWith("fc") || normalized.startsWith("fd")) return true;
  if (
    normalized.startsWith("fe8") ||
    normalized.startsWith("fe9") ||
    normalized.startsWith("fea") ||
    normalized.startsWith("feb")
  ) {
    return true;
  }
  if (normalized.startsWith("ff")) return true;
  if (normalized.startsWith("::ffff:")) {
    const v4Part = normalized.slice("::ffff:".length);
    if (net.isIPv4(v4Part)) return isPrivateOrReservedIpv4(v4Part);
    return true;
  }
  return false;
}

export function validatePublicWebhookUrl(
  rawUrl: string
): { ok: true; url: URL } | { ok: false; reason: string } {
  let urlObj: URL;
  try {
    urlObj = new URL(rawUrl.trim());
  } catch {
    return { ok: false, reason: "Invalid webhook URL syntax." };
  }

  if (urlObj.protocol !== "https:" && urlObj.protocol !== "http:") {
    return { ok: false, reason: "Only HTTP and HTTPS webhook URLs are allowed." };
  }

  if (urlObj.username || urlObj.password) {
    return { ok: false, reason: "Embedded credentials in webhook URLs are blocked." };
  }

  const host = urlObj.hostname.toLowerCase().replace(/^\[|\]$/g, "").replace(/\.$/, "");
  if (!host) {
    return { ok: false, reason: "Missing webhook hostname." };
  }

  if (BLOCKED_EXACT_HOSTS.has(host) || BLOCKED_SUFFIXES.some((sfx) => host.endsWith(sfx))) {
    return { ok: false, reason: "Private or local webhook hostnames are blocked." };
  }

  const ipType = net.isIP(host);
  if (ipType === 4 && isPrivateOrReservedIpv4(host)) {
    return { ok: false, reason: "Private or reserved IPv4 webhook targets are blocked." };
  }
  if (ipType === 6 && isPrivateOrReservedIpv6(host)) {
    return { ok: false, reason: "Private or reserved IPv6 webhook targets are blocked." };
  }

  if (/^(0x[0-9a-f]+|\d+)$/i.test(host)) {
    return { ok: false, reason: "Numeric IP literal hostnames are blocked." };
  }

  return { ok: true, url: urlObj };
}

/**
 * Validates binary magic bytes for PDF and DOCX uploads so spoofed file extensions
 * cannot be passed to document parsers.
 */
export function validateReceiptFileMagicBytes(
  fileName: string,
  buffer: Buffer
): { ok: true } | { ok: false; reason: string } {
  const lower = fileName.toLowerCase();

  if (lower.endsWith(".pdf")) {
    const headerSlice = buffer.subarray(0, 1024).toString("latin1");
    if (!headerSlice.includes("%PDF-")) {
      return {
        ok: false,
        reason: "Uploaded PDF does not contain a valid %PDF- binary header.",
      };
    }
    return { ok: true };
  }

  if (lower.endsWith(".docx")) {
    if (buffer.length < 4 || buffer[0] !== 0x50 || buffer[1] !== 0x4b) {
      return {
        ok: false,
        reason: "Uploaded DOCX does not contain a valid ZIP/PK container header.",
      };
    }
    return { ok: true };
  }

  if (lower.endsWith(".txt") || lower.endsWith(".md")) {
    return { ok: true };
  }

  return {
    ok: false,
    reason: "Unsupported file format. Upload PDF, DOCX, TXT, or MD.",
  };
}

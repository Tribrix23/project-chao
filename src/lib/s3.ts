import crypto from "node:crypto";

const DEFAULT_PUBLIC_BUCKET = "https://bucket-smartassist.devctr.com";

function hmac(key: crypto.BinaryLike, data: string): Buffer {
  return crypto.createHmac("sha256", key).update(data, "utf8").digest();
}

function sha256Hex(data: Buffer | string): string {
  return crypto.createHash("sha256").update(data).digest("hex");
}

function encodeS3Path(pathname: string): string {
  return pathname
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");
}

export function getBucketPublicBaseUrl(): string {
  return (process.env.S3_PUBLIC_URL?.trim() || DEFAULT_PUBLIC_BUCKET).replace(/\/+$/, "");
}

export function isS3Configured(): boolean {
  return Boolean(
    process.env.S3_API?.trim() &&
    process.env.ACCESS_ID?.trim() &&
    process.env.SECRET_ACCESS_KEY?.trim(),
  );
}

export async function uploadToBucket(params: {
  key: string;
  body: Buffer;
  contentType: string;
}): Promise<{ ok: boolean; url: string | null; error: string | null }> {
  const s3Api = process.env.S3_API?.trim();
  const accessKeyId = process.env.ACCESS_ID?.trim();
  const secretAccessKey = process.env.SECRET_ACCESS_KEY?.trim();

  if (!s3Api || !accessKeyId || !secretAccessKey) {
    return { ok: false, url: null, error: "S3_API, ACCESS_ID, or SECRET_ACCESS_KEY is not configured." };
  }

  const endpoint = new URL(s3Api);
  const cleanKey = params.key.replace(/^\/+/, "");
  const basePath = endpoint.pathname.replace(/\/+$/, "");
  const objectPath = encodeS3Path(`${basePath}/${cleanKey}`);
  const targetUrl = `${endpoint.origin}${objectPath}`;

  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const dateStamp = amzDate.slice(0, 8);
  const region = process.env.S3_REGION?.trim() || "auto";
  const service = "s3";
  const payloadHash = sha256Hex(params.body);

  const canonicalHeaders =
    `content-type:${params.contentType}\n` +
    `host:${endpoint.host}\n` +
    `x-amz-content-sha256:${payloadHash}\n` +
    `x-amz-date:${amzDate}\n`;
  const signedHeaders = "content-type;host;x-amz-content-sha256;x-amz-date";

  const canonicalRequest = [
    "PUT",
    objectPath,
    "",
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join("\n");

  const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;
  const stringToSign = [
    "AWS4-HMAC-SHA256",
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join("\n");

  const kDate = hmac(`AWS4${secretAccessKey}`, dateStamp);
  const kRegion = hmac(kDate, region);
  const kService = hmac(kRegion, service);
  const kSigning = hmac(kService, "aws4_request");
  const signature = crypto.createHmac("sha256", kSigning).update(stringToSign, "utf8").digest("hex");

  const authorization =
    `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${credentialScope}, ` +
    `SignedHeaders=${signedHeaders}, Signature=${signature}`;

  const response = await fetch(targetUrl, {
    method: "PUT",
    headers: {
      "Content-Type": params.contentType,
      "x-amz-content-sha256": payloadHash,
      "x-amz-date": amzDate,
      Authorization: authorization,
    },
    body: new Uint8Array(params.body),
  });

  if (!response.ok) {
    const details = await response.text().catch(() => "");
    return {
      ok: false,
      url: null,
      error: `Bucket upload failed (${response.status})${details ? `: ${details.slice(0, 200)}` : ""}`,
    };
  }

  return {
    ok: true,
    url: `${getBucketPublicBaseUrl()}/${cleanKey}`,
    error: null,
  };
}

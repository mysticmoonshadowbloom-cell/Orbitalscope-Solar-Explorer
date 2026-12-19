import { S3Client, GetObjectCommand, HeadObjectCommand, DeleteObjectCommand, PutBucketCorsCommand } from "@aws-sdk/client-s3";
import { createPresignedPost } from "@aws-sdk/s3-presigned-post";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

const bucket = process.env.ORBITSCOPE_DISCOVERY_BUCKET;
let client;
export function discoveryBucket() {
  if (!bucket) throw new Error("Discovery object storage is not configured.");
  return bucket;
}
export function discoveryS3() {
  if (!process.env.AWS_ACCESS_KEY_ID || !process.env.AWS_SECRET_ACCESS_KEY || !process.env.AWS_ENDPOINT_URL_S3) {
    throw new Error("Private Discovery object storage credentials are not configured for this deployment.");
  }
  if (!client) client = new S3Client({
    region: process.env.AWS_REGION || "ap-southeast-1",
    endpoint: process.env.AWS_ENDPOINT_URL_S3,
    forcePathStyle: true,
    requestChecksumCalculation: "WHEN_REQUIRED",
    credentials: { accessKeyId: process.env.AWS_ACCESS_KEY_ID, secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY }
  });
  return client;
}
export async function presignDiscoveryUpload(key, contentType, maxBytes) {
  const s3 = discoveryS3(), name = discoveryBucket();
  const allowedOrigins = [...new Set([
    process.env.BETTER_AUTH_URL,
    process.env.VERCEL_URL ? "https://" + process.env.VERCEL_URL : null,
    "https://orbitscope-solar-explorer-git-feature-auth-foundation-ethen6.vercel.app",
    ...(process.env.NODE_ENV === "production" ? [] : ["http://localhost:5173"])
  ].filter(Boolean))];
  try {
    await s3.send(new PutBucketCorsCommand({ Bucket: name, CORSConfiguration: { CORSRules: [{
      AllowedOrigins: allowedOrigins,
      AllowedMethods: ["POST","GET","HEAD"],
      AllowedHeaders: ["*"],
      ExposeHeaders: ["ETag"],
      MaxAgeSeconds: 1800
    }] } }));
  } catch (error) {
    if (!String(error?.name || "").includes("NotImplemented")) throw error;
  }
  const signed = await createPresignedPost(s3, {
    Bucket: name,
    Key: key,
    Expires: 600,
    Fields: { "Content-Type": contentType },
    Conditions: [["content-length-range",1,maxBytes],["eq","$Content-Type",contentType]]
  });
  return { url: signed.url, method: "POST", fields: signed.fields, expiresInSeconds: 600 };
}
export async function inspectDiscoveryObject(key) {
  return discoveryS3().send(new HeadObjectCommand({ Bucket: discoveryBucket(), Key: key }));
}
export async function readDiscoveryObject(key) {
  const result = await discoveryS3().send(new GetObjectCommand({ Bucket: discoveryBucket(), Key: key }));
  return new Uint8Array(await result.Body.transformToByteArray());
}
export async function readDiscoveryHeader(key, length = 65536) {
  const result = await discoveryS3().send(new GetObjectCommand({ Bucket: discoveryBucket(), Key: key, Range: `bytes=0-${length-1}` }));
  return new Uint8Array(await result.Body.transformToByteArray());
}
export async function presignDiscoveryDownload(key, expiresInSeconds = 300) {
  const command = new GetObjectCommand({ Bucket: discoveryBucket(), Key: key });
  return getSignedUrl(discoveryS3(), command, { expiresIn: expiresInSeconds });
}
export async function deleteDiscoveryObject(key) {
  return discoveryS3().send(new DeleteObjectCommand({ Bucket: discoveryBucket(), Key: key }));
}

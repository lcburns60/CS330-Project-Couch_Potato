import sharp from "sharp";
import {AccountError} from "./accountTransaction.js";

const MAX_BYTES = 60 * 1024;
const MAX_DIMENSION = 256;

// Never trust the browser's MIME type or dimensions. Decode the JPEG and
// re-encode it on the server; do not preserve metadata or trailing data.
export async function validateAvatar(dataUrl) {
    const match = typeof dataUrl === "string" && dataUrl.match(/^data:image\/jpeg;base64,([A-Za-z0-9+/]+={0,2})$/);
    if (!match || match[1].length > Math.ceil(MAX_BYTES / 3) * 4) {
        throw new AccountError(400, "Provide a JPEG image of at most 60 KiB");
    }
    const input = Buffer.from(match[1], "base64");
    if (input.length > MAX_BYTES || input.toString("base64") !== match[1]) {
        throw new AccountError(400, "Invalid image encoding or size");
    }
    try {
        const image = sharp(input, {limitInputPixels: MAX_DIMENSION ** 2, failOn: "warning"});
        const metadata = await image.metadata();
        if (metadata.format !== "jpeg" || !metadata.width || !metadata.height ||
            metadata.width > MAX_DIMENSION || metadata.height > MAX_DIMENSION) throw new Error();
        for (const quality of [85, 70, 55, 40]) {
            const output = await image.clone().rotate().jpeg({quality}).toBuffer();
            if (output.length <= MAX_BYTES) return output;
        }
    } catch {
        throw new AccountError(400, "Invalid JPEG or image exceeds 256 × 256 pixels");
    }
    throw new AccountError(400, "Image could not be compressed to 60 KiB");
}

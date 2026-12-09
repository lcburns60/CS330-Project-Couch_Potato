/**
 * avatar.js
 *
 * Validates and processes user profile images before database storage.
 * Images are decoded and re-encoded on the backend to enforce size
 * restrictions and remove embedded metadata.
 *
 * Exports:
 * - validateAvatar(dataUrl): Validate and compress a JPEG profile image.
 */

import sharp from "sharp";

import { AccountError } from "./accountTransaction.js";

// Maximum image file size (60 KiB).
const MAX_BYTES = 60 * 1024;

// Maximum image width and height in pixels.
const MAX_DIMENSION = 256;


/**
 * Validates and re-encodes a Base64-encoded JPEG profile image.
 *
 * @param {string} dataUrl - Base64-encoded JPEG data URL.
 * @returns {Promise<Buffer>} Processed JPEG image as binary data.
 * @throws {AccountError} If the image is invalid or exceeds size limits.
 */
export async function validateAvatar(dataUrl) {
    // Validate the data URL format and encoded size before decoding.
    const match = typeof dataUrl === "string" &&
        dataUrl.match(/^data:image\/jpeg;base64,([A-Za-z0-9+/]+={0,2})$/);

    if (!match || match[1].length > Math.ceil(MAX_BYTES / 3) * 4) {
        throw new AccountError(
            400,
            "Provide a JPEG image of at most 60 KiB"
        );
    }

    // Decode the image and verify its binary size and Base64 encoding.
    const input = Buffer.from(match[1], "base64");

    if (
        input.length > MAX_BYTES ||
        input.toString("base64") !== match[1]
    ) {
        throw new AccountError(400, "Invalid image encoding or size");
    }

    try {
        // Limit decoded pixel count and reject image decoding warnings.
        const image = sharp(input, {
            limitInputPixels: MAX_DIMENSION ** 2,
            failOn: "warning"
        });

        // Verify the actual image format and dimensions rather
        // than trusting information supplied by the browser.
        const metadata = await image.metadata();

        if (
            metadata.format !== "jpeg" ||
            !metadata.width ||
            !metadata.height ||
            metadata.width > MAX_DIMENSION ||
            metadata.height > MAX_DIMENSION
        ) {
            throw new Error();
        }

        // Correct image orientation and re-encode without preserving
        // metadata. Gradually reduce JPEG quality until the image fits.
        for (const quality of [85, 70, 55, 40]) {
            const output = await image.clone()
                .rotate()
                .jpeg({ quality })
                .toBuffer();

            if (output.length <= MAX_BYTES) {
                return output;
            }
        }

    } catch {
        throw new AccountError(
            400,
            "Invalid JPEG or image exceeds 256 × 256 pixels"
        );
    }

    // Reject images that exceed the size limit at every quality level.
    throw new AccountError(400, "Image could not be compressed to 60 KiB");
}
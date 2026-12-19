const decoder = new TextDecoder("ascii");

function parseFitsValue(raw) {
  const value = raw.trim();
  if (!value) return null;
  if (value.startsWith("'")) {
    const end = value.indexOf("'", 1);
    return (end < 0 ? value.slice(1) : value.slice(1, end)).replace(/''/g, "'").trim();
  }
  if (value === "T") return true;
  if (value === "F") return false;
  const numeric = value.replace(/[dD]/g, "E");
  if (/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[Ee][+-]?\d+)?$/.test(numeric)) return Number(numeric);
  return value;
}

export function parseFitsHeader(input, options = {}) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  const maxHeaderBytes = options.maxHeaderBytes ?? 65536;
  if (bytes.byteLength < 2880) throw new Error("FITS file is too short to contain a complete header block.");
  const limit = Math.min(bytes.byteLength, maxHeaderBytes);
  const cards = {};
  let endOffset = -1;
  let simple = false;
  for (let offset = 0; offset + 80 <= limit; offset += 80) {
    const card = decoder.decode(bytes.subarray(offset, offset + 80));
    const key = card.slice(0, 8).trim();
    if (offset === 0) {
      if (key !== "SIMPLE" || !/^\s*=\s*T(?:\s|\/|$)/.test(card.slice(8))) {
        throw new Error("Invalid FITS primary header: first card must declare SIMPLE = T.");
      }
      simple = true;
    }
    if (key === "END") { endOffset = offset + 80; break; }
    if (key && card[8] === "=") {
      const raw = card.slice(10);
      let valueText = raw;
      if (!raw.trimStart().startsWith("'")) valueText = raw.split("/")[0];
      else {
        const start = raw.indexOf("'");
        let end = start + 1;
        while (end < raw.length) {
          if (raw[end] === "'") {
            if (raw[end + 1] === "'") { end += 2; continue; }
            break;
          }
          end += 1;
        }
        valueText = raw.slice(start, end + 1);
      }
      cards[key] = parseFitsValue(valueText);
    }
  }
  if (!simple || endOffset < 0) throw new Error("FITS END card was not found in the first 64 KiB.");
  const headerBytes = Math.ceil(endOffset / 2880) * 2880;
  const bitpix = Number(cards.BITPIX);
  const naxis = Number(cards.NAXIS);
  if (![8,16,32,64,-32,-64].includes(bitpix)) throw new Error("Unsupported or missing FITS BITPIX value.");
  if (!Number.isInteger(naxis) || naxis < 0 || naxis > 9) throw new Error("Invalid FITS NAXIS value.");
  const axes = [];
  for (let i = 1; i <= naxis; i += 1) {
    const axis = Number(cards[`NAXIS${i}`]);
    if (!Number.isSafeInteger(axis) || axis < 1) throw new Error(`Invalid FITS NAXIS${i} dimension.`);
    axes.push(axis);
  }
  if (naxis < 2) throw new Error("FITS file is valid but does not contain a 2D image plane.");
  const pixels = axes.reduce((total, axis) => total * axis, 1);
  const expectedDataBytes = pixels * (Math.abs(bitpix) / 8);
  if (!Number.isSafeInteger(expectedDataBytes) || headerBytes + expectedDataBytes > bytes.byteLength) {
    if (options.headerOnly) {
      // A ranged read contains only the header; image data length is checked by object size separately.
    } else {
      throw new Error("FITS image data is truncated or its dimensions exceed the file length.");
    }
  }
  return {
    valid: true,
    headerBytes,
    bitpix,
    naxis,
    axes,
    width: axes[0],
    height: axes[1],
    expectedDataBytes,
    object: cards.OBJECT ?? null,
    telescope: cards.TELESCOP ?? null,
    instrument: cards.INSTRUME ?? null,
    dateObs: cards.DATE_OBS ?? cards.DATE ?? null,
    exposureSeconds: cards.EXPTIME ?? cards.EXPOSURE ?? null,
    ctype1: cards.CTYPE1 ?? null,
    ctype2: cards.CTYPE2 ?? null,
    crval1: cards.CRVAL1 ?? null,
    crval2: cards.CRVAL2 ?? null,
    crpix1: cards.CRPIX1 ?? null,
    crpix2: cards.CRPIX2 ?? null,
    cdelt1: cards.CDELT1 ?? null,
    cdelt2: cards.CDELT2 ?? null,
    ...(options.includeCards ? { cards } : {})
  };
}

export function detectImageFormat(fileName, mediaType = "") {
  const name = String(fileName || "").toLowerCase();
  const mime = String(mediaType || "").toLowerCase().split(";")[0].trim();
  if (/\.(fits|fit|fts|fits\.fz)$/.test(name) || ["application/fits","image/fits","application/x-fits"].includes(mime)) return "fits";
  if (/\.png$/.test(name) || mime === "image/png") return "png";
  if (/\.(jpe?g)$/.test(name) || mime === "image/jpeg") return "jpeg";
  if (/\.webp$/.test(name) || mime === "image/webp") return "webp";
  return null;
}

export function validateRasterSignature(input, format) {
  const b = input instanceof Uint8Array ? input : new Uint8Array(input);
  if (format === "png") return b.length >= 8 && [137,80,78,71,13,10,26,10].every((v,i)=>b[i]===v);
  if (format === "jpeg") return b.length >= 3 && b[0]===255 && b[1]===216 && b[2]===255;
  if (format === "webp") return b.length >= 12 && decoder.decode(b.subarray(0,4))==="RIFF" && decoder.decode(b.subarray(8,12))==="WEBP";
  return false;
}

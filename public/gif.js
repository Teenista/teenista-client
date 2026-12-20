// Encode a short GIF from local images. The fixed 3/3/2 palette keeps the
// output predictable and independent of browser image encoders.
function lzw(pixels) {
    const output = [];
    let accumulator = 0, pending = 0;
    const emit = code => {
        accumulator |= code << pending;
        pending += 9;
        while (pending >= 8) {
            output.push(accumulator & 255);
            accumulator >>>= 8;
            pending -= 8;
        }
    };
    for (let offset = 0; offset < pixels.length; offset += 240) {
        emit(256); // Reset before the GIF decoder increases the code width.
        for (const pixel of pixels.subarray(offset, offset + 240)) emit(pixel);
    }
    emit(257);
    if (pending) output.push(accumulator);
    return Uint8Array.from(output);
}

export async function makeGif(files, name, delay) {
    if (files.length < 2 || files.length > 12 || !Number.isInteger(delay) || delay < 8 || delay > 100) {
        throw new Error('input');
    }
    const size = 240;
    const palette = new Uint8Array(768);
    for (let index = 0; index < 256; index++) {
        palette[index * 3] = Math.round(((index >>> 5) & 7) * 255 / 7);
        palette[index * 3 + 1] = Math.round(((index >>> 2) & 7) * 255 / 7);
        palette[index * 3 + 2] = (index & 3) * 85;
    }
    const encode = string => new TextEncoder().encode(string);
    const word = number => [number & 255, number >>> 8];
    const blocks = [
        encode('GIF89a'), Uint8Array.of(...word(size), ...word(size), 0xf7, 0, 0), palette,
        Uint8Array.of(0x21, 0xff, 11), encode('NETSCAPE2.0'), Uint8Array.of(3, 1, 0, 0, 0),
    ];
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    const pixels = new Uint8Array(size * size);
    for (const file of files) {
        const image = await createImageBitmap(file);
        try {
            const ratio = Math.min(size / image.width, size / image.height);
            const width = Math.round(image.width * ratio), height = Math.round(image.height * ratio);
            context.fillStyle = '#162844';
            context.fillRect(0, 0, size, size);
            context.drawImage(image, (size - width) / 2, (size - height) / 2, width, height);
            const frame = context.getImageData(0, 0, size, size).data;
            for (let index = 0; index < pixels.length; index++) {
                pixels[index] = (frame[4 * index] & 224) | ((frame[4 * index + 1] & 224) >>> 3) |
                    (frame[4 * index + 2] >>> 6);
            }
        } finally { image.close(); }
        blocks.push(
            Uint8Array.of(0x21, 0xf9, 4, 0, ...word(delay), 0, 0),
            Uint8Array.of(0x2c, 0, 0, 0, 0, ...word(size), ...word(size), 0, 8),
        );
        const data = lzw(pixels);
        for (let index = 0; index < data.length; index += 255) {
            const block = data.subarray(index, index + 255);
            blocks.push(Uint8Array.of(block.length), block);
        }
        blocks.push(Uint8Array.of(0));
    }
    blocks.push(Uint8Array.of(0x3b));
    return new File(blocks, name + '.gif', { type: 'image/gif' });
}

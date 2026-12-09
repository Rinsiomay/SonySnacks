import multer from 'multer';
import { HttpException } from '../exceptions/http-exception.js';
import { MAX_PHOTO_BYTES } from '../utils/product-photo.js';

// Terima satu berkas di field `file` (kontrak §3). Disimpan di memori dulu supaya
// jenis berkas bisa diperiksa dari isinya sebelum ditulis ke disk.
const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
        fileSize: MAX_PHOTO_BYTES,
        files: 1
    }
});

export function receivePhoto(req, res, next) {
    upload.single('file')(req, res, (err) => {
        if (!err) return next();
        if (err.code === 'LIMIT_FILE_SIZE') {
            return next(new HttpException({
                status: 422,
                title: 'Unprocessable Entity',
                code: 'VALIDATION_ERROR',
                detail: 'Ukuran foto maksimal 5 MB',
                errors: [{ 
                    path: '/file', 
                    message: 'Ukuran foto maksimal 5 MB.'
                }],
            }));
        }
        return next(new HttpException({
            status: 400,
            title: 'Bad Request',
            code: 'INVALID_REQUEST',
            detail: 'Body multipart tidak valid.',
            errors: [{ 
                path: '/file', 
                message: err.message
            }],
        }));
    });
}

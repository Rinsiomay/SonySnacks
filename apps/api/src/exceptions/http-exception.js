export class HttpException extends Error {
    constructor({ status, title, code, detail, errors }) {
        super(detail);
        this.name = 'HttpException';
        this.status = status;
        this.title = title;
        this.code = code;
        this.detail = detail;
        this.errors = errors;
    }
}
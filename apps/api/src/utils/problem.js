export function sendProblem(res, { status, title, code, detail, errors }) {
    const body = { type: 'about:blank', title, status, detail, code };
    if (errors && errors.length > 0) body.errors = errors;
    if (res.headersSent) return;
    res.status(status).type('application/problem+json').json(body); 
}
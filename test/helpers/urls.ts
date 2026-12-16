// Tests need URLs that carry credentials, for example to prove they are rejected or never echoed.
// Building them through the URL API keeps literal `user:password@host` strings, which secret
// scanners report, out of the source. The values passed in are always synthetic.
export function credentialUrl(url: string, username: string, password: string): URL {
    const result = new URL(url);
    result.username = username;
    result.password = password;
    return result;
}

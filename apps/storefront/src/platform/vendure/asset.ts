// Only rewrite the two known image prefixes. Never proxy a supplied origin.
export function localAsset(url: string) {
    return url.replace(/^http:\/\/(?:localhost|127\.0\.0\.1):3000\/assets\//, '/assets/');
}

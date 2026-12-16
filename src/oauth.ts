export function authorizationUrl(clientId: string, redirectUri: string, state: string): string {
    const url = new URL('https://logincert.anaf.ro/anaf-oauth2/v1/authorize');
    url.search = new URLSearchParams({
        response_type: 'code', client_id: clientId, redirect_uri: redirectUri,
        token_content_type: 'jwt', state,
    }).toString();
    return url.toString();
}

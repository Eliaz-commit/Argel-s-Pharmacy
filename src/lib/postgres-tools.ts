/** Give libpq tools credentials through environment variables, never process arguments. */
export function postgresToolEnv(connection = process.env.DATABASE_URL): NodeJS.ProcessEnv {
    if (!connection) throw new Error('DATABASE_URL is required.');
    const url = new URL(connection);
    return {
        ...process.env,
        PGHOST: url.hostname,
        PGPORT: url.port || '5432',
        PGDATABASE: decodeURIComponent(url.pathname.slice(1)),
        PGUSER: decodeURIComponent(url.username),
        PGPASSWORD: decodeURIComponent(url.password),
        PGCONNECT_TIMEOUT: '5',
        ...(url.searchParams.has('sslmode') ? { PGSSLMODE: url.searchParams.get('sslmode')! } : {}),
    };
}

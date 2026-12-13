export declare const routes: (((({
    api: {
        "open-sync": {
            oauth: {
                callback: {
                    get: {
                        body: unknown;
                        params: {};
                        query: unknown;
                        headers: unknown;
                        response: {
                            200: Response;
                        };
                    };
                };
            };
        };
    };
} & ({
    api: {
        "open-sync": {
            providers: {
                ":providerId": {
                    return: {
                        ":id": {
                            get: {
                                body: unknown;
                                params: {
                                    providerId: string;
                                    id: string;
                                };
                                query: unknown;
                                headers: unknown;
                                response: {
                                    200: Response;
                                    422: {
                                        type: 'validation';
                                        on: string;
                                        summary?: string;
                                        message?: string;
                                        found?: unknown;
                                        property?: string;
                                        expected?: string;
                                    };
                                };
                            };
                        };
                    };
                };
            };
        };
    };
} & ((((((((((({
    public: {
        directory: {
            get: {
                body: unknown;
                params: {};
                query: {
                    page?: number | undefined;
                };
                headers: unknown;
                response: {
                    200: Response;
                    422: {
                        type: 'validation';
                        on: string;
                        summary?: string;
                        message?: string;
                        found?: unknown;
                        property?: string;
                        expected?: string;
                    };
                };
            };
        };
    };
} & {
    "llms.txt": {
        get: {
            body: unknown;
            params: {};
            query: unknown;
            headers: unknown;
            response: {
                200: Response;
            };
        };
    };
}) | ({
    public: {
        directory: {
            get: {
                body: unknown;
                params: {};
                query: {
                    page?: number | undefined;
                };
                headers: unknown;
                response: {
                    200: Response;
                    422: {
                        type: 'validation';
                        on: string;
                        summary?: string;
                        message?: string;
                        found?: unknown;
                        property?: string;
                        expected?: string;
                    };
                };
            };
        };
    };
} & {
    "llms.txt": {
        get: {
            body: unknown;
            params: {};
            query: unknown;
            headers: unknown;
            response: {
                200: Response;
            };
        };
    };
} & {
    "robots.txt": {
        get: {
            body: unknown;
            params: {};
            query: unknown;
            headers: unknown;
            response: {
                200: Response;
            };
        };
    };
} & {
    "sitemap.xml": {
        get: {
            body: unknown;
            params: {};
            query: {
                page?: number | undefined;
            };
            headers: unknown;
            response: {
                200: Response;
                422: {
                    type: 'validation';
                    on: string;
                    summary?: string;
                    message?: string;
                    found?: unknown;
                    property?: string;
                    expected?: string;
                };
            };
        };
    };
})) & {
    public: {
        get: {
            body: unknown;
            params: {};
            query: unknown;
            headers: unknown;
            response: {
                200: Response;
            };
        };
    };
}) & {
    public: {
        entities: {
            ":publicId": {
                get: {
                    body: unknown;
                    params: {
                        publicId: string;
                    };
                    query: unknown;
                    headers: unknown;
                    response: {
                        200: string;
                        404: string;
                        406: string;
                        422: {
                            type: 'validation';
                            on: string;
                            summary?: string;
                            message?: string;
                            found?: unknown;
                            property?: string;
                            expected?: string;
                        };
                        500: {
                            error: string;
                        };
                    };
                };
            };
        };
    };
}) & {
    public: {
        pages: {
            ":publicId": {
                get: {
                    body: unknown;
                    params: {
                        publicId: string;
                    };
                    query: unknown;
                    headers: unknown;
                    response: {
                        200: string;
                        404: string;
                        406: string;
                        422: {
                            type: 'validation';
                            on: string;
                            summary?: string;
                            message?: string;
                            found?: unknown;
                            property?: string;
                            expected?: string;
                        };
                        500: {
                            error: string;
                        };
                    };
                };
            };
        };
    };
}) & {
    public: {
        pages: {
            ":publicId": {
                markdown: {
                    get: {
                        body: unknown;
                        params: {
                            publicId: string;
                        };
                        query: unknown;
                        headers: unknown;
                        response: {
                            200: string;
                            404: string;
                            422: {
                                type: 'validation';
                                on: string;
                                summary?: string;
                                message?: string;
                                found?: unknown;
                                property?: string;
                                expected?: string;
                            };
                            500: {
                                error: string;
                            };
                        };
                    };
                };
            };
        };
    };
}) & {
    public: {
        entities: {
            ":publicId": {
                markdown: {
                    get: {
                        body: unknown;
                        params: {
                            publicId: string;
                        };
                        query: unknown;
                        headers: unknown;
                        response: {
                            200: Response;
                            422: {
                                type: 'validation';
                                on: string;
                                summary?: string;
                                message?: string;
                                found?: unknown;
                                property?: string;
                                expected?: string;
                            };
                        };
                    };
                };
            };
        };
    };
}) & {
    public: {
        records: {
            ":publicId": {
                get: {
                    body: unknown;
                    params: {
                        publicId: string;
                    };
                    query: unknown;
                    headers: unknown;
                    response: {
                        200: string;
                        404: {
                            error: string;
                        };
                        422: {
                            type: 'validation';
                            on: string;
                            summary?: string;
                            message?: string;
                            found?: unknown;
                            property?: string;
                            expected?: string;
                        };
                        500: {
                            error: string;
                        };
                    };
                };
            };
        };
    };
}) & {
    public: {
        records: {
            ":publicId": {
                markdown: {
                    get: {
                        body: unknown;
                        params: {
                            publicId: string;
                        };
                        query: unknown;
                        headers: unknown;
                        response: {
                            200: string;
                            404: {
                                error: string;
                            };
                            422: {
                                type: 'validation';
                                on: string;
                                summary?: string;
                                message?: string;
                                found?: unknown;
                                property?: string;
                                expected?: string;
                            };
                            500: {
                                error: string;
                            };
                        };
                    };
                };
            };
        };
    };
}) & {
    public: {
        assets: {
            ":publicId": {
                get: {
                    body: unknown;
                    params: {
                        publicId: string;
                    };
                    query: unknown;
                    headers: {
                        range?: string | undefined;
                        'if-range'?: string | undefined;
                        'if-none-match'?: string | undefined;
                    };
                    response: {
                        200: import("elysia").ElysiaFile | File;
                        206: import("elysia").ElysiaFile | File;
                        304: void;
                        404: {
                            error: string;
                        };
                        416: void;
                        422: {
                            type: 'validation';
                            on: string;
                            summary?: string;
                            message?: string;
                            found?: unknown;
                            property?: string;
                            expected?: string;
                        };
                        500: {
                            error: string;
                        };
                    };
                };
            };
        };
    };
}) & {
    public: {
        "*": {
            get: {
                body: unknown;
                params: {
                    "*": string;
                } & {};
                query: unknown;
                headers: unknown;
                response: {
                    200: Response;
                    422: {
                        type: 'validation';
                        on: string;
                        summary?: string;
                        message?: string;
                        found?: unknown;
                        property?: string;
                        expected?: string;
                    };
                };
            };
        };
    };
}))) & {
    ".well-known": {
        webauthn: {
            get: {
                body: unknown;
                params: {};
                query: unknown;
                headers: unknown;
                response: {
                    200: {
                        origins: string[];
                    };
                    422: {
                        type: 'validation';
                        on: string;
                        summary?: string;
                        message?: string;
                        found?: unknown;
                        property?: string;
                        expected?: string;
                    };
                };
            };
        };
    };
} & {
    ".well-known": {
        "*": {
            [x: string]: {
                body: unknown;
                params: {
                    "*": string;
                } & {};
                query: unknown;
                headers: unknown;
                response: {
                    200: Response;
                    422: {
                        type: 'validation';
                        on: string;
                        summary?: string;
                        message?: string;
                        found?: unknown;
                        property?: string;
                        expected?: string;
                    };
                };
            };
        };
    };
}) & {
    mcp: {
        "asset-transfers": {
            uploads: {
                ":requestId": {
                    put: {
                        body: unknown;
                        params: {
                            requestId: string;
                        };
                        query: unknown;
                        headers: unknown;
                        response: {
                            201: {
                                address: string;
                                publication: {
                                    isPublic: boolean;
                                };
                                readableId: string;
                                name: string;
                                mediaType: string;
                                extension: string | null;
                                sizeBytes: number;
                                createdAt: string;
                                updatedAt: string;
                                usages: ({
                                    kind: "record";
                                    record: {
                                        address: string;
                                        readableId: string;
                                        title: string;
                                        source: {
                                            provider: string;
                                            kind: string;
                                        };
                                    };
                                    presentation: "attachment" | "embed";
                                } | {
                                    kind: "page";
                                    page: {
                                        address: string;
                                        publication: {
                                            isPublic: boolean;
                                            publishedRevisionNumber: number | null;
                                        };
                                        readableId: string;
                                        title: string;
                                        excerpt: string;
                                        temporalCoverage: string | null;
                                        revisionNumber: number;
                                        createdAt: string;
                                        updatedAt: string;
                                    };
                                    presentation: "attachment" | "embed";
                                } | {
                                    kind: "entity_image";
                                    entity: {
                                        address: string;
                                        publication: {
                                            isPublic: boolean;
                                        };
                                        readableId: string;
                                        name: string;
                                        description: string;
                                        entityType: "location" | "organization" | "person" | null;
                                        isSelf: boolean;
                                    };
                                })[];
                                depicts: {
                                    entity: {
                                        address: string;
                                        publication: {
                                            isPublic: boolean;
                                        };
                                        readableId: string;
                                        name: string;
                                        description: string;
                                        entityType: "location" | "organization" | "person" | null;
                                        isSelf: boolean;
                                    };
                                    source: "confirmed" | "detected";
                                }[];
                            };
                            400: {
                                error: {
                                    code: string;
                                    message: string;
                                };
                            };
                            404: {
                                error: {
                                    code: string;
                                    message: string;
                                };
                            };
                            409: {
                                error: {
                                    code: "asset_name_conflict";
                                    message: string;
                                    allowDuplicateRetryAvailable: true;
                                };
                            };
                            413: {
                                error: {
                                    code: string;
                                    message: string;
                                };
                            };
                            415: {
                                error: {
                                    code: string;
                                    message: string;
                                };
                            };
                            422: {
                                type: 'validation';
                                on: string;
                                summary?: string;
                                message?: string;
                                found?: unknown;
                                property?: string;
                                expected?: string;
                            };
                        };
                    };
                };
            };
        };
    };
} & {
    mcp: {
        "asset-transfers": {
            downloads: {
                ":requestId": {
                    options: {
                        body: unknown;
                        params: {
                            requestId: string;
                        } & {};
                        query: unknown;
                        headers: unknown;
                        response: {
                            200: Response;
                            422: {
                                type: 'validation';
                                on: string;
                                summary?: string;
                                message?: string;
                                found?: unknown;
                                property?: string;
                                expected?: string;
                            };
                        };
                    };
                };
            };
        };
    };
} & {
    mcp: {
        "asset-transfers": {
            downloads: {
                ":requestId": {
                    get: {
                        body: unknown;
                        params: {
                            requestId: string;
                        };
                        query: unknown;
                        headers: unknown;
                        response: {
                            200: import("elysia").ElysiaFile | File;
                            404: {
                                error: {
                                    code: string;
                                    message: string;
                                };
                            };
                            422: {
                                type: 'validation';
                                on: string;
                                summary?: string;
                                message?: string;
                                found?: unknown;
                                property?: string;
                                expected?: string;
                            };
                        };
                    };
                };
            };
        };
    };
}) & {
    mcp: {
        post: {
            body: unknown;
            params: {};
            query: unknown;
            headers: unknown;
            response: {
                200: Response;
            };
        };
    };
}) & {
    api: {
        auth: {
            "*": {
                [x: string]: {
                    body: unknown;
                    params: {
                        "*": string;
                    } & {};
                    query: unknown;
                    headers: unknown;
                    response: {
                        200: Response;
                        422: {
                            type: 'validation';
                            on: string;
                            summary?: string;
                            message?: string;
                            found?: unknown;
                            property?: string;
                            expected?: string;
                        };
                    };
                };
            };
        };
    };
} & {
    api: {
        "owner-registration": {
            get: {
                body: unknown;
                params: {};
                query: unknown;
                headers: unknown;
                response: {
                    200: {
                        ownerRegistered: boolean;
                    };
                    422: {
                        type: 'validation';
                        on: string;
                        summary?: string;
                        message?: string;
                        found?: unknown;
                        property?: string;
                        expected?: string;
                    };
                    500: {
                        error: string;
                    };
                };
            };
        };
    };
} & {
    api: {
        mcp: {
            "authorization-client": {
                get: {
                    body: {};
                    params: {};
                    query: {
                        clientId: string;
                    };
                    headers: {};
                    response: {
                        200: {
                            clientId: string;
                            verifiedClientId: string | null;
                            suggestedName: string | null;
                        };
                        400: {
                            error: string;
                        };
                        401: {
                            error: string;
                        };
                        403: {
                            error: string;
                        };
                        404: {
                            error: string;
                        };
                        422: {
                            type: 'validation';
                            on: string;
                            summary?: string;
                            message?: string;
                            found?: unknown;
                            property?: string;
                            expected?: string;
                        };
                    };
                };
            };
        };
    } & {
        mcp: {
            clients: {
                post: {
                    body: {
                        changeMessage: string;
                        clientId: string;
                        codeChallenge: string;
                        name: string;
                    };
                    params: {};
                    query: {};
                    headers: {};
                    response: {
                        201: {
                            id: string;
                            name: string;
                            verifiedClientId: string | null;
                            createdAt: string;
                            updatedAt: string;
                            archivedAt: string | null;
                        };
                        400: {
                            error: string;
                        };
                        401: {
                            error: string;
                        };
                        403: {
                            error: string;
                        };
                        404: {
                            error: string;
                        };
                        409: {
                            error: string;
                        };
                        422: {
                            type: 'validation';
                            on: string;
                            summary?: string;
                            message?: string;
                            found?: unknown;
                            property?: string;
                            expected?: string;
                        };
                    };
                };
            };
        };
    } & {
        mcp: {
            clients: {
                get: {
                    body: {};
                    params: {};
                    query: {};
                    headers: {};
                    response: {
                        200: {
                            serverUrl: string;
                            items: {
                                id: string;
                                name: string;
                                verifiedClientId: string | null;
                                createdAt: string;
                                updatedAt: string;
                                archivedAt: string | null;
                            }[];
                        };
                        400: {
                            error: string;
                        };
                        401: {
                            error: string;
                        };
                        403: {
                            error: string;
                        };
                        404: {
                            error: string;
                        };
                        422: {
                            type: 'validation';
                            on: string;
                            summary?: string;
                            message?: string;
                            found?: unknown;
                            property?: string;
                            expected?: string;
                        };
                    };
                };
            };
        };
    } & {
        mcp: {
            clients: {
                ":clientAuthorizationId": {
                    patch: {
                        body: {
                            changeMessage: string;
                            name: string;
                        };
                        params: {
                            clientAuthorizationId: string;
                        };
                        query: {};
                        headers: {};
                        response: {
                            200: {
                                id: string;
                                name: string;
                                verifiedClientId: string | null;
                                createdAt: string;
                                updatedAt: string;
                                archivedAt: string | null;
                            };
                            400: {
                                error: string;
                            };
                            401: {
                                error: string;
                            };
                            403: {
                                error: string;
                            };
                            404: {
                                error: string;
                            };
                            409: {
                                error: string;
                            };
                            422: {
                                type: 'validation';
                                on: string;
                                summary?: string;
                                message?: string;
                                found?: unknown;
                                property?: string;
                                expected?: string;
                            };
                        };
                    };
                };
            };
        };
    } & {
        mcp: {
            clients: {
                ":clientAuthorizationId": {
                    archive: {
                        put: {
                            body: {
                                changeMessage: string;
                            };
                            params: {
                                clientAuthorizationId: string;
                            };
                            query: {};
                            headers: {};
                            response: {
                                204: void;
                                400: {
                                    error: string;
                                };
                                401: {
                                    error: string;
                                };
                                403: {
                                    error: string;
                                };
                                404: {
                                    error: string;
                                };
                                422: {
                                    type: 'validation';
                                    on: string;
                                    summary?: string;
                                    message?: string;
                                    found?: unknown;
                                    property?: string;
                                    expected?: string;
                                };
                            };
                        };
                    };
                };
            };
        };
    };
} & {
    api: {
        assets: {
            post: {
                body: {
                    changeMessage: string;
                    name: string;
                    file: File;
                    allowDuplicate?: boolean | undefined;
                };
                params: {};
                query: {};
                headers: {};
                response: {
                    201: {
                        archivedAt: Date | null;
                        publishedAt: string | null;
                        readableId: string;
                        name: string;
                        mediaType: string;
                        extension: string | null;
                        sizeBytes: number;
                        createdAt: Date;
                        updatedAt: Date;
                        usages: ({
                            kind: "record";
                            record: {
                                readableId: string;
                                title: string;
                                source: {
                                    provider: string;
                                    kind: string;
                                };
                            };
                            presentation: "attachment" | "embed";
                        } | {
                            kind: "page";
                            page: {
                                archivedAt: Date | null;
                                publishedAt: string | null;
                                publishedRevisionNumber: number | null;
                                readableId: string;
                                title: string;
                                excerpt: string;
                                temporalCoverage: string | null;
                                revisionNumber: number;
                                createdAt: Date;
                                updatedAt: Date;
                            };
                            presentation: "attachment" | "embed";
                        } | {
                            kind: "entity_image";
                            entity: {
                                readableId: string;
                                name: string;
                                description: string;
                                entityType: "location" | "organization" | "person" | null;
                                isSelf: boolean;
                            };
                        })[];
                        depicts: {
                            entity: {
                                readableId: string;
                                name: string;
                                description: string;
                                entityType: "location" | "organization" | "person" | null;
                                isSelf: boolean;
                            };
                            source: "confirmed" | "detected";
                        }[];
                    };
                    400: {
                        error: string;
                    };
                    401: {
                        error: string;
                    };
                    409: {
                        error: string;
                        nameConflict: true;
                    };
                    422: {
                        type: 'validation';
                        on: string;
                        summary?: string;
                        message?: string;
                        found?: unknown;
                        property?: string;
                        expected?: string;
                    };
                };
            };
        };
    } & {
        assets: {
            get: {
                body: {};
                params: {};
                query: {
                    limit?: number | undefined;
                    offset?: number | undefined;
                    status?: "active" | "archived" | undefined;
                    visibility?: "all" | "private" | "public" | undefined;
                    kind?: "entity_image" | undefined;
                };
                headers: {};
                response: {
                    200: {
                        total: number;
                        nextOffset: number | null;
                        items: {
                            archivedAt: Date | null;
                            publishedAt: string | null;
                            readableId: string;
                            name: string;
                            mediaType: string;
                            extension: string | null;
                            sizeBytes: number;
                            createdAt: Date;
                            updatedAt: Date;
                        }[];
                    };
                    401: {
                        error: string;
                    };
                    422: {
                        type: 'validation';
                        on: string;
                        summary?: string;
                        message?: string;
                        found?: unknown;
                        property?: string;
                        expected?: string;
                    };
                };
            };
        };
    };
} & {
    api: {
        assets: {
            ":assetReadableId": {
                faces: {
                    get: {
                        body: {};
                        params: {
                            assetReadableId: string;
                        };
                        query: {};
                        headers: {};
                        response: {
                            200: {
                                state: "failed" | "not_processed" | "processing" | "queued" | "ready" | "unsupported";
                                error: string | null;
                                outdated: boolean;
                                faces: {
                                    readableId: string;
                                    box: [number, number, number, number];
                                    decision: "automatic" | "dismissed" | "person" | "unknown";
                                    entity: {
                                        readableId: string;
                                        name: string;
                                        description: string;
                                        entityType: "location" | "organization" | "person" | null;
                                        isSelf: boolean;
                                    } | null;
                                    similarity: number | null;
                                    needsReview: boolean;
                                }[];
                            };
                            404: {
                                error: string;
                            };
                            422: {
                                type: 'validation';
                                on: string;
                                summary?: string;
                                message?: string;
                                found?: unknown;
                                property?: string;
                                expected?: string;
                            };
                        };
                    };
                };
            };
        };
    } & {
        assets: {
            ":assetReadableId": {
                faces: {
                    analyze: {
                        post: {
                            body: {};
                            params: {
                                assetReadableId: string;
                            };
                            query: {};
                            headers: {};
                            response: {
                                200: {
                                    state: "failed" | "not_processed" | "processing" | "queued" | "ready" | "unsupported";
                                    error: string | null;
                                    outdated: boolean;
                                    faces: {
                                        readableId: string;
                                        box: [number, number, number, number];
                                        decision: "automatic" | "dismissed" | "person" | "unknown";
                                        entity: {
                                            readableId: string;
                                            name: string;
                                            description: string;
                                            entityType: "location" | "organization" | "person" | null;
                                            isSelf: boolean;
                                        } | null;
                                        similarity: number | null;
                                        needsReview: boolean;
                                    }[];
                                };
                                404: {
                                    error: string;
                                };
                                422: {
                                    type: 'validation';
                                    on: string;
                                    summary?: string;
                                    message?: string;
                                    found?: unknown;
                                    property?: string;
                                    expected?: string;
                                };
                            };
                        };
                    };
                };
            };
        };
    } & {
        assets: {
            ":assetReadableId": {
                faces: {
                    ":faceReadableId": {
                        annotation: {
                            put: {
                                body: {
                                    decision: "person";
                                    entityReadableId: string;
                                } | {
                                    decision: "automatic" | "dismissed" | "unknown";
                                };
                                params: {
                                    assetReadableId: string;
                                    faceReadableId: string;
                                };
                                query: {};
                                headers: {};
                                response: {
                                    200: {
                                        state: "failed" | "not_processed" | "processing" | "queued" | "ready" | "unsupported";
                                        error: string | null;
                                        outdated: boolean;
                                        faces: {
                                            readableId: string;
                                            box: [number, number, number, number];
                                            decision: "automatic" | "dismissed" | "person" | "unknown";
                                            entity: {
                                                readableId: string;
                                                name: string;
                                                description: string;
                                                entityType: "location" | "organization" | "person" | null;
                                                isSelf: boolean;
                                            } | null;
                                            similarity: number | null;
                                            needsReview: boolean;
                                        }[];
                                    };
                                    404: {
                                        error: string;
                                    };
                                    422: {
                                        type: 'validation';
                                        on: string;
                                        summary?: string;
                                        message?: string;
                                        found?: unknown;
                                        property?: string;
                                        expected?: string;
                                    };
                                };
                            };
                        };
                    };
                };
            };
        };
    } & {
        assets: {
            ":assetReadableId": {
                faces: {
                    ":faceReadableId": {
                        crop: {
                            get: {
                                body: {};
                                params: {
                                    assetReadableId: string;
                                    faceReadableId: string;
                                };
                                query: {};
                                headers: {};
                                response: {
                                    200: Response;
                                    404: {
                                        readonly error: "Face not found";
                                    };
                                    422: {
                                        type: 'validation';
                                        on: string;
                                        summary?: string;
                                        message?: string;
                                        found?: unknown;
                                        property?: string;
                                        expected?: string;
                                    };
                                };
                            };
                        };
                    };
                };
            };
        };
    };
} & {
    api: {
        entities: {
            ":entityReadableId": {
                images: {
                    get: {
                        body: {};
                        params: {
                            entityReadableId: string;
                        };
                        query: {
                            limit?: number | undefined;
                            offset?: number | undefined;
                        };
                        headers: {};
                        response: {
                            200: {
                                items: {
                                    archivedAt: Date | null;
                                    publishedAt: string | null;
                                    readableId: string;
                                    name: string;
                                    mediaType: string;
                                    extension: string | null;
                                    sizeBytes: number;
                                    createdAt: Date;
                                    updatedAt: Date;
                                }[];
                                nextOffset: number | null;
                            };
                            404: {
                                error: string;
                            };
                            422: {
                                type: 'validation';
                                on: string;
                                summary?: string;
                                message?: string;
                                found?: unknown;
                                property?: string;
                                expected?: string;
                            };
                        };
                    };
                };
            };
        };
    };
} & {
    api: {
        "face-recognition": {
            settings: {
                get: {
                    body: {};
                    params: {};
                    query: {};
                    headers: {};
                    response: {
                        200: {
                            model: {
                                analysisVersion: string;
                                defaultThreshold: number;
                            };
                            threshold: number;
                        };
                        422: {
                            type: 'validation';
                            on: string;
                            summary?: string;
                            message?: string;
                            found?: unknown;
                            property?: string;
                            expected?: string;
                        };
                    };
                };
            };
        };
    } & {
        "face-recognition": {
            settings: {
                put: {
                    body: {
                        threshold: number;
                        rematch: boolean;
                        analysisVersion: string;
                    };
                    params: {};
                    query: {};
                    headers: {};
                    response: {
                        200: {
                            model: {
                                analysisVersion: string;
                                defaultThreshold: number;
                            };
                            threshold: number;
                        };
                        409: {
                            error: string;
                        };
                        422: {
                            type: 'validation';
                            on: string;
                            summary?: string;
                            message?: string;
                            found?: unknown;
                            property?: string;
                            expected?: string;
                        };
                    };
                };
            };
        };
    } & {
        "face-recognition": {
            processing: {
                get: {
                    body: {};
                    params: {};
                    query: {
                        filter?: "all" | "failed" | "pending" | "ready" | "unsupported" | undefined;
                        offset?: number | undefined;
                        limit?: number | undefined;
                    };
                    headers: {};
                    response: {
                        200: {
                            model: {
                                name: string;
                                state: "checking" | "not_downloaded" | "ready" | "unavailable" | "unchecked";
                                downloaded: boolean;
                                error: string | null;
                                checkedAt: string | null;
                            };
                            counts: {
                                queued: number;
                                ready: number;
                                failed: number;
                                unsupported: number;
                            };
                            items: {
                                asset: {
                                    archivedAt: Date | null;
                                    publishedAt: string | null;
                                    readableId: string;
                                    name: string;
                                    mediaType: string;
                                    extension: string | null;
                                    sizeBytes: number;
                                    createdAt: Date;
                                    updatedAt: Date;
                                };
                                state: "failed" | "processing" | "queued" | "ready" | "unsupported";
                                error: string | null;
                            }[];
                            nextOffset: number | null;
                        };
                        422: {
                            type: 'validation';
                            on: string;
                            summary?: string;
                            message?: string;
                            found?: unknown;
                            property?: string;
                            expected?: string;
                        };
                    };
                };
            };
        };
    } & {
        "face-recognition": {
            retry: {
                post: {
                    body: {};
                    params: {};
                    query: {};
                    headers: {};
                    response: {
                        200: {
                            accepted: true;
                        };
                        422: {
                            type: 'validation';
                            on: string;
                            summary?: string;
                            message?: string;
                            found?: unknown;
                            property?: string;
                            expected?: string;
                        };
                    };
                };
            };
        };
    } & {
        "face-recognition": {
            model: {
                check: {
                    post: {
                        body: {};
                        params: {};
                        query: {};
                        headers: {};
                        response: {
                            200: {
                                accepted: true;
                            };
                            422: {
                                type: 'validation';
                                on: string;
                                summary?: string;
                                message?: string;
                                found?: unknown;
                                property?: string;
                                expected?: string;
                            };
                        };
                    };
                };
            };
        };
    };
} & {
    api: {
        assets: {
            ":assetReadableId": {
                get: {
                    body: {};
                    params: {
                        assetReadableId: string;
                    };
                    query: {
                        includeArchived?: boolean | undefined;
                    };
                    headers: {};
                    response: {
                        200: {
                            archivedAt: Date | null;
                            publishedAt: string | null;
                            readableId: string;
                            name: string;
                            mediaType: string;
                            extension: string | null;
                            sizeBytes: number;
                            createdAt: Date;
                            updatedAt: Date;
                            usages: ({
                                kind: "record";
                                record: {
                                    readableId: string;
                                    title: string;
                                    source: {
                                        provider: string;
                                        kind: string;
                                    };
                                };
                                presentation: "attachment" | "embed";
                            } | {
                                kind: "page";
                                page: {
                                    archivedAt: Date | null;
                                    publishedAt: string | null;
                                    publishedRevisionNumber: number | null;
                                    readableId: string;
                                    title: string;
                                    excerpt: string;
                                    temporalCoverage: string | null;
                                    revisionNumber: number;
                                    createdAt: Date;
                                    updatedAt: Date;
                                };
                                presentation: "attachment" | "embed";
                            } | {
                                kind: "entity_image";
                                entity: {
                                    readableId: string;
                                    name: string;
                                    description: string;
                                    entityType: "location" | "organization" | "person" | null;
                                    isSelf: boolean;
                                };
                            })[];
                            depicts: {
                                entity: {
                                    readableId: string;
                                    name: string;
                                    description: string;
                                    entityType: "location" | "organization" | "person" | null;
                                    isSelf: boolean;
                                };
                                source: "confirmed" | "detected";
                            }[];
                        };
                        401: {
                            error: string;
                        };
                        404: {
                            error: string;
                        };
                        422: {
                            type: 'validation';
                            on: string;
                            summary?: string;
                            message?: string;
                            found?: unknown;
                            property?: string;
                            expected?: string;
                        };
                    };
                };
            };
        };
    } & {
        assets: {
            ":assetReadableId": {
                preview: {
                    get: {
                        body: {};
                        params: {
                            assetReadableId: string;
                        };
                        query: {
                            includeArchived?: boolean | undefined;
                        };
                        headers: {};
                        response: {
                            200: {
                                archivedAt: Date | null;
                                readableId: string;
                                name: string;
                                mediaType: string;
                                extension: string | null;
                                sizeBytes: number;
                            };
                            401: {
                                error: string;
                            };
                            404: {
                                error: string;
                            };
                            422: {
                                type: 'validation';
                                on: string;
                                summary?: string;
                                message?: string;
                                found?: unknown;
                                property?: string;
                                expected?: string;
                            };
                        };
                    };
                };
            };
        };
    } & {
        assets: {
            ":assetReadableId": {
                content: {
                    get: {
                        body: {};
                        params: {
                            assetReadableId: string;
                        };
                        query: {
                            includeArchived?: boolean | undefined;
                            download?: "true" | undefined;
                        };
                        headers: {
                            range?: string | undefined;
                            'if-range'?: string | undefined;
                            'if-none-match'?: string | undefined;
                        };
                        response: {
                            200: Response;
                            401: {
                                error: string;
                            };
                            422: {
                                type: 'validation';
                                on: string;
                                summary?: string;
                                message?: string;
                                found?: unknown;
                                property?: string;
                                expected?: string;
                            };
                        };
                    };
                };
            };
        };
    } & {
        assets: {
            ":assetReadableId": {
                unarchive: {
                    put: {
                        body: {
                            changeMessage: string;
                        };
                        params: {
                            assetReadableId: string;
                        };
                        query: {};
                        headers: {};
                        response: {
                            204: void;
                            401: {
                                error: string;
                            };
                            404: {
                                error: string;
                            };
                            409: {
                                error: string;
                                blockers: {
                                    resourceType: "asset" | "entity" | "page";
                                    readableId: string;
                                    name: string;
                                }[];
                            };
                            422: {
                                type: 'validation';
                                on: string;
                                summary?: string;
                                message?: string;
                                found?: unknown;
                                property?: string;
                                expected?: string;
                            };
                        };
                    };
                };
            };
        };
    } & {
        assets: {
            ":assetReadableId": {
                put: {
                    body: {
                        changeMessage: string;
                        name: string;
                    };
                    params: {
                        assetReadableId: string;
                    };
                    query: {};
                    headers: {};
                    response: {
                        200: {
                            archivedAt: Date | null;
                            publishedAt: string | null;
                            readableId: string;
                            name: string;
                            mediaType: string;
                            extension: string | null;
                            sizeBytes: number;
                            createdAt: Date;
                            updatedAt: Date;
                            usages: ({
                                kind: "record";
                                record: {
                                    readableId: string;
                                    title: string;
                                    source: {
                                        provider: string;
                                        kind: string;
                                    };
                                };
                                presentation: "attachment" | "embed";
                            } | {
                                kind: "page";
                                page: {
                                    archivedAt: Date | null;
                                    publishedAt: string | null;
                                    publishedRevisionNumber: number | null;
                                    readableId: string;
                                    title: string;
                                    excerpt: string;
                                    temporalCoverage: string | null;
                                    revisionNumber: number;
                                    createdAt: Date;
                                    updatedAt: Date;
                                };
                                presentation: "attachment" | "embed";
                            } | {
                                kind: "entity_image";
                                entity: {
                                    readableId: string;
                                    name: string;
                                    description: string;
                                    entityType: "location" | "organization" | "person" | null;
                                    isSelf: boolean;
                                };
                            })[];
                            depicts: {
                                entity: {
                                    readableId: string;
                                    name: string;
                                    description: string;
                                    entityType: "location" | "organization" | "person" | null;
                                    isSelf: boolean;
                                };
                                source: "confirmed" | "detected";
                            }[];
                        };
                        401: {
                            error: string;
                        };
                        404: {
                            error: string;
                        };
                        422: {
                            type: 'validation';
                            on: string;
                            summary?: string;
                            message?: string;
                            found?: unknown;
                            property?: string;
                            expected?: string;
                        };
                    };
                };
            };
        };
    } & {
        assets: {
            ":assetReadableId": {
                archive: {
                    put: {
                        body: {
                            changeMessage: string;
                        };
                        params: {
                            assetReadableId: string;
                        };
                        query: {};
                        headers: {};
                        response: {
                            204: void;
                            401: {
                                error: string;
                            };
                            404: {
                                error: string;
                            };
                            409: {
                                error: string;
                            } | {
                                error: string;
                                blockers: ({
                                    kind: "record";
                                    record: {
                                        readableId: string;
                                        title: string;
                                        source: {
                                            provider: string;
                                            kind: string;
                                        };
                                    };
                                    presentation: "attachment" | "embed";
                                } | {
                                    kind: "page";
                                    page: {
                                        archivedAt: Date | null;
                                        publishedAt: string | null;
                                        publishedRevisionNumber: number | null;
                                        readableId: string;
                                        title: string;
                                        excerpt: string;
                                        temporalCoverage: string | null;
                                        revisionNumber: number;
                                        createdAt: Date;
                                        updatedAt: Date;
                                    };
                                    presentation: "attachment" | "embed";
                                } | {
                                    kind: "entity_image";
                                    entity: {
                                        readableId: string;
                                        name: string;
                                        description: string;
                                        entityType: "location" | "organization" | "person" | null;
                                        isSelf: boolean;
                                    };
                                })[];
                            };
                            422: {
                                type: 'validation';
                                on: string;
                                summary?: string;
                                message?: string;
                                found?: unknown;
                                property?: string;
                                expected?: string;
                            };
                        };
                    };
                };
            };
        };
    };
} & {
    api: {
        entities: {
            post: {
                body: {
                    changeMessage: string;
                    entityType?: "location" | "organization" | "person" | null | undefined;
                    name: string;
                    description: string;
                    allowDuplicate?: boolean | undefined;
                };
                params: {};
                query: {};
                headers: {};
                response: {
                    201: {
                        archivedAt: Date | null;
                        publishedAt: string | null;
                        readableId: string;
                        name: string;
                        description: string;
                        entityType: "location" | "organization" | "person" | null;
                        isSelf: boolean;
                        image: {
                            archivedAt: Date | null;
                            publishedAt: string | null;
                            readableId: string;
                            name: string;
                            mediaType: string;
                            extension: string | null;
                            sizeBytes: number;
                            createdAt: Date;
                            updatedAt: Date;
                        } | null;
                        createdAt: Date;
                        updatedAt: Date;
                    };
                    401: {
                        error: string;
                    };
                    409: {
                        error: string;
                        nameConflict: true;
                    };
                    422: {
                        type: 'validation';
                        on: string;
                        summary?: string;
                        message?: string;
                        found?: unknown;
                        property?: string;
                        expected?: string;
                    };
                };
            };
        };
    } & {
        entities: {
            get: {
                body: {};
                params: {};
                query: {
                    limit?: number | undefined;
                    offset?: number | undefined;
                    status?: "active" | "archived" | undefined;
                    visibility?: "all" | "private" | "public" | undefined;
                    entityType?: "all" | "location" | "organization" | "person" | "untyped" | undefined;
                };
                headers: {};
                response: {
                    200: {
                        total: number;
                        nextOffset: number | null;
                        items: {
                            archivedAt: Date | null;
                            publishedAt: string | null;
                            readableId: string;
                            name: string;
                            description: string;
                            entityType: "location" | "organization" | "person" | null;
                            isSelf: boolean;
                            image: {
                                archivedAt: Date | null;
                                publishedAt: string | null;
                                readableId: string;
                                name: string;
                                mediaType: string;
                                extension: string | null;
                                sizeBytes: number;
                                createdAt: Date;
                                updatedAt: Date;
                            } | null;
                            createdAt: Date;
                            updatedAt: Date;
                        }[];
                    };
                    401: {
                        error: string;
                    };
                    422: {
                        type: 'validation';
                        on: string;
                        summary?: string;
                        message?: string;
                        found?: unknown;
                        property?: string;
                        expected?: string;
                    };
                };
            };
        };
    };
} & {
    api: {
        entities: {
            ":entityReadableId": {
                get: {
                    body: {};
                    params: {
                        entityReadableId: string;
                    };
                    query: {
                        includeArchived?: boolean | undefined;
                    };
                    headers: {};
                    response: {
                        200: {
                            archivedAt: Date | null;
                            publishedAt: string | null;
                            readableId: string;
                            name: string;
                            description: string;
                            entityType: "location" | "organization" | "person" | null;
                            isSelf: boolean;
                            image: {
                                archivedAt: Date | null;
                                publishedAt: string | null;
                                readableId: string;
                                name: string;
                                mediaType: string;
                                extension: string | null;
                                sizeBytes: number;
                                createdAt: Date;
                                updatedAt: Date;
                            } | null;
                            createdAt: Date;
                            updatedAt: Date;
                        };
                        401: {
                            error: string;
                        };
                        404: {
                            error: string;
                        };
                        422: {
                            type: 'validation';
                            on: string;
                            summary?: string;
                            message?: string;
                            found?: unknown;
                            property?: string;
                            expected?: string;
                        };
                    };
                };
            };
        };
    } & {
        entities: {
            ":entityReadableId": {
                preview: {
                    get: {
                        body: {};
                        params: {
                            entityReadableId: string;
                        };
                        query: {
                            includeArchived?: boolean | undefined;
                        };
                        headers: {};
                        response: {
                            200: {
                                archivedAt: Date | null;
                                name: string;
                                description: string;
                                image: {
                                    readableId: string;
                                } | null;
                            };
                            401: {
                                error: string;
                            };
                            404: {
                                error: string;
                            };
                            422: {
                                type: 'validation';
                                on: string;
                                summary?: string;
                                message?: string;
                                found?: unknown;
                                property?: string;
                                expected?: string;
                            };
                        };
                    };
                };
            };
        };
    } & {
        entities: {
            ":entityReadableId": {
                unarchive: {
                    put: {
                        body: {
                            changeMessage: string;
                        };
                        params: {
                            entityReadableId: string;
                        };
                        query: {};
                        headers: {};
                        response: {
                            204: void;
                            401: {
                                error: string;
                            };
                            404: {
                                error: string;
                            };
                            409: {
                                error: string;
                                blockers: {
                                    resourceType: "asset" | "entity" | "page";
                                    readableId: string;
                                    name: string;
                                }[];
                            };
                            422: {
                                type: 'validation';
                                on: string;
                                summary?: string;
                                message?: string;
                                found?: unknown;
                                property?: string;
                                expected?: string;
                            };
                        };
                    };
                };
            };
        };
    } & {
        entities: {
            ":entityReadableId": {
                patch: {
                    body: {
                        changeMessage: string;
                        entityType?: "location" | "organization" | "person" | null | undefined;
                        name: string;
                        description: string;
                    };
                    params: {
                        entityReadableId: string;
                    };
                    query: {};
                    headers: {};
                    response: {
                        200: {
                            archivedAt: Date | null;
                            publishedAt: string | null;
                            readableId: string;
                            name: string;
                            description: string;
                            entityType: "location" | "organization" | "person" | null;
                            isSelf: boolean;
                            image: {
                                archivedAt: Date | null;
                                publishedAt: string | null;
                                readableId: string;
                                name: string;
                                mediaType: string;
                                extension: string | null;
                                sizeBytes: number;
                                createdAt: Date;
                                updatedAt: Date;
                            } | null;
                            createdAt: Date;
                            updatedAt: Date;
                        };
                        401: {
                            error: string;
                        };
                        404: {
                            error: string;
                        };
                        422: {
                            type: 'validation';
                            on: string;
                            summary?: string;
                            message?: string;
                            found?: unknown;
                            property?: string;
                            expected?: string;
                        };
                    };
                };
            };
        };
    } & {
        entities: {
            ":entityReadableId": {
                image: {
                    put: {
                        body: {
                            changeMessage: string;
                            assetReadableId: string;
                        };
                        params: {
                            entityReadableId: string;
                        };
                        query: {};
                        headers: {};
                        response: {
                            200: {
                                archivedAt: Date | null;
                                publishedAt: string | null;
                                readableId: string;
                                name: string;
                                description: string;
                                entityType: "location" | "organization" | "person" | null;
                                isSelf: boolean;
                                image: {
                                    archivedAt: Date | null;
                                    publishedAt: string | null;
                                    readableId: string;
                                    name: string;
                                    mediaType: string;
                                    extension: string | null;
                                    sizeBytes: number;
                                    createdAt: Date;
                                    updatedAt: Date;
                                } | null;
                                createdAt: Date;
                                updatedAt: Date;
                            };
                            400: {
                                error: string;
                            };
                            401: {
                                error: string;
                            };
                            404: {
                                error: string;
                            };
                            409: {
                                error: string;
                            };
                            422: {
                                type: 'validation';
                                on: string;
                                summary?: string;
                                message?: string;
                                found?: unknown;
                                property?: string;
                                expected?: string;
                            };
                        };
                    };
                };
            };
        };
    } & {
        entities: {
            ":entityReadableId": {
                image: {
                    delete: {
                        body: {
                            changeMessage: string;
                        };
                        params: {
                            entityReadableId: string;
                        };
                        query: {};
                        headers: {};
                        response: {
                            200: {
                                archivedAt: Date | null;
                                publishedAt: string | null;
                                readableId: string;
                                name: string;
                                description: string;
                                entityType: "location" | "organization" | "person" | null;
                                isSelf: boolean;
                                image: {
                                    archivedAt: Date | null;
                                    publishedAt: string | null;
                                    readableId: string;
                                    name: string;
                                    mediaType: string;
                                    extension: string | null;
                                    sizeBytes: number;
                                    createdAt: Date;
                                    updatedAt: Date;
                                } | null;
                                createdAt: Date;
                                updatedAt: Date;
                            };
                            401: {
                                error: string;
                            };
                            404: {
                                error: string;
                            };
                            422: {
                                type: 'validation';
                                on: string;
                                summary?: string;
                                message?: string;
                                found?: unknown;
                                property?: string;
                                expected?: string;
                            };
                        };
                    };
                };
            };
        };
    } & {
        entities: {
            ":entityReadableId": {
                archive: {
                    put: {
                        body: {
                            changeMessage: string;
                        };
                        params: {
                            entityReadableId: string;
                        };
                        query: {};
                        headers: {};
                        response: {
                            204: void;
                            401: {
                                error: string;
                            };
                            404: {
                                error: string;
                            };
                            409: {
                                error: string;
                            } | {
                                error: string;
                                blockers: {
                                    page: {
                                        archivedAt: Date | null;
                                        publishedAt: string | null;
                                        publishedRevisionNumber: number | null;
                                        readableId: string;
                                        title: string;
                                        excerpt: string;
                                        temporalCoverage: string | null;
                                        revisionNumber: number;
                                        createdAt: Date;
                                        updatedAt: Date;
                                    };
                                    fragment: string | null;
                                }[];
                            };
                            422: {
                                type: 'validation';
                                on: string;
                                summary?: string;
                                message?: string;
                                found?: unknown;
                                property?: string;
                                expected?: string;
                            };
                        };
                    };
                };
            };
        };
    };
} & {
    api: {
        hypermedia: {
            search: {
                get: {
                    body: {};
                    params: {};
                    query: {
                        status?: "active" | "archived" | undefined;
                        visibility?: "all" | "private" | "public" | undefined;
                        entityType?: "all" | "location" | "organization" | "person" | "untyped" | undefined;
                        query: string;
                        resourceTypes?: string | undefined;
                        limit?: number | undefined;
                        interval?: "with" | "without" | undefined;
                        time?: string | undefined;
                        assetKind?: "entity_image" | undefined;
                        recordProvider?: string | undefined;
                        recordKind?: string | undefined;
                        recordCreatedFrom?: Date | undefined;
                        recordCreatedTo?: Date | undefined;
                        recordUpdatedFrom?: Date | undefined;
                        recordUpdatedTo?: Date | undefined;
                    };
                    headers: {};
                    response: {
                        200: {
                            results: ({
                                address: string;
                                matchExcerpt: string | null;
                                resourceType: "entity";
                                entity: {
                                    archivedAt: Date | null;
                                    publishedAt: string | null;
                                    readableId: string;
                                    name: string;
                                    description: string;
                                    entityType: "location" | "organization" | "person" | null;
                                    isSelf: boolean;
                                    image: {
                                        archivedAt: Date | null;
                                        publishedAt: string | null;
                                        readableId: string;
                                        name: string;
                                        mediaType: string;
                                        extension: string | null;
                                        sizeBytes: number;
                                        createdAt: Date;
                                        updatedAt: Date;
                                    } | null;
                                    createdAt: Date;
                                    updatedAt: Date;
                                };
                            } | {
                                address: string;
                                matchExcerpt: string | null;
                                resourceType: "knowledge_page";
                                knowledgePage: {
                                    archivedAt: Date | null;
                                    publishedAt: string | null;
                                    publishedRevisionNumber: number | null;
                                    readableId: string;
                                    title: string;
                                    excerpt: string;
                                    temporalCoverage: string | null;
                                    revisionNumber: number;
                                    createdAt: Date;
                                    updatedAt: Date;
                                };
                            } | {
                                address: string;
                                matchExcerpt: string | null;
                                resourceType: "asset";
                                asset: {
                                    archivedAt: Date | null;
                                    publishedAt: string | null;
                                    readableId: string;
                                    name: string;
                                    mediaType: string;
                                    extension: string | null;
                                    sizeBytes: number;
                                    createdAt: Date;
                                    updatedAt: Date;
                                };
                            } | {
                                address: string;
                                matchExcerpt: string | null;
                                resourceType: "record";
                                record: {
                                    publishedAt: string | null;
                                    readableId: string;
                                    title: string;
                                    source: {
                                        provider: string;
                                        kind: string;
                                        id: string;
                                        url: string | null;
                                    };
                                    sourceCreatedAt: string | null;
                                    sourceUpdatedAt: string | null;
                                    sourceOccurredAt: string | null;
                                    createdAt: Date;
                                    updatedAt: Date;
                                };
                            })[];
                            totalMatches: number;
                            truncated: boolean;
                        };
                        400: {
                            error: string;
                        };
                        401: {
                            error: string;
                        };
                        422: {
                            type: 'validation';
                            on: string;
                            summary?: string;
                            message?: string;
                            found?: unknown;
                            property?: string;
                            expected?: string;
                        };
                    };
                };
            };
        };
    };
} & {
    api: {
        "public-site": {};
    } & {
        "public-site": {
            get: {
                body: {};
                params: {};
                query: {};
                headers: {};
                response: {
                    200: {
                        homepage: {
                            readableId: string;
                            publicId: string;
                            title: string;
                        } | null;
                    };
                    401: {
                        error: string;
                    };
                    422: {
                        type: 'validation';
                        on: string;
                        summary?: string;
                        message?: string;
                        found?: unknown;
                        property?: string;
                        expected?: string;
                    };
                };
            };
        };
    } & {
        "public-site": {
            homepage: {
                put: {
                    body: {
                        readableId: string | null;
                    };
                    params: {};
                    query: {};
                    headers: {};
                    response: {
                        200: {
                            saved: true;
                        };
                        401: {
                            error: string;
                        };
                        404: {
                            error: string;
                        };
                        422: {
                            type: 'validation';
                            on: string;
                            summary?: string;
                            message?: string;
                            found?: unknown;
                            property?: string;
                            expected?: string;
                        };
                    };
                };
            };
        };
    };
} & {
    api: {
        publications: {
            ":resourceType": {
                ":readableId": {
                    get: {
                        body: {};
                        params: {
                            resourceType: "asset" | "entity" | "page" | "record";
                            readableId: string;
                        };
                        query: {};
                        headers: {};
                        response: {
                            200: {
                                publicId: string | null;
                                publishedAt: string | null;
                                resourceType: "page";
                                publishedRevisionNumber: number | null;
                            } | {
                                publicId: string | null;
                                publishedAt: string | null;
                                resourceType: "asset" | "entity" | "record";
                            };
                            400: {
                                error: string;
                            };
                            401: {
                                error: string;
                            };
                            404: {
                                error: string;
                            };
                            422: {
                                type: 'validation';
                                on: string;
                                summary?: string;
                                message?: string;
                                found?: unknown;
                                property?: string;
                                expected?: string;
                            };
                            500: {
                                error: string;
                            };
                        };
                    };
                };
            };
        };
    } & {
        publications: {
            approvals: {
                post: {
                    body: {
                        resourceType: "page";
                        readableId: string;
                        action: "publish";
                        revisionNumber: number;
                    } | {
                        resourceType: "page";
                        readableId: string;
                        action: "unpublish";
                    } | {
                        resourceType: "asset" | "entity" | "record";
                        readableId: string;
                        action: "publish" | "unpublish";
                    };
                    params: {};
                    query: {};
                    headers: {};
                    response: {
                        200: {
                            state: "ready";
                            approvalId: string;
                            expiresAt: string;
                            authorizationExpiresAt: string | null;
                            preparation: {
                                resource: {
                                    resourceType: "asset" | "entity" | "page" | "record";
                                    readableId: string;
                                    name: string;
                                };
                                publication: {
                                    publicId: string | null;
                                    publishedAt: string | null;
                                };
                                includedImage: {
                                    resource: {
                                        resourceType: "asset" | "entity" | "page" | "record";
                                        readableId: string;
                                        name: string;
                                    };
                                    publication: {
                                        publicId: string | null;
                                        publishedAt: string | null;
                                    };
                                } | null;
                                entityIdentity: {
                                    description: string;
                                    entityType: "location" | "organization" | "person" | null;
                                } | null;
                                pageRevision: {
                                    publicHomepage: boolean;
                                    revisionNumber: number | null;
                                    publishedRevisionNumber: number | null;
                                } | null;
                                blockers: {
                                    reason: "image_unavailable" | "public_entity_image" | "public_page_reference" | "public_record_reference" | "reference_not_public" | "reference_unavailable";
                                    resource: {
                                        resourceType: "asset" | "entity" | "page" | "record";
                                        readableId: string;
                                        name: string;
                                    };
                                }[];
                            };
                            options: {
                                challenge: string;
                                rpId?: string | undefined;
                                timeout?: number | undefined;
                                allowCredentials?: {
                                    id: string;
                                    type: "public-key";
                                }[] | undefined;
                                userVerification: "required";
                            };
                        };
                        400: {
                            error: string;
                        };
                        401: {
                            error: string;
                        };
                        403: {
                            error: string;
                        };
                        404: {
                            error: string;
                        };
                        409: {
                            state: "blocked";
                            error: string;
                            blockers: {
                                reason: "image_unavailable" | "public_entity_image" | "public_page_reference" | "public_record_reference" | "reference_not_public" | "reference_unavailable";
                                resource: {
                                    resourceType: "asset" | "entity" | "page" | "record";
                                    readableId: string;
                                    name: string;
                                };
                            }[];
                        } | {
                            state: "approval_invalid" | "passkey_required";
                            error: string;
                        };
                        422: {
                            type: 'validation';
                            on: string;
                            summary?: string;
                            message?: string;
                            found?: unknown;
                            property?: string;
                            expected?: string;
                        };
                        500: {
                            error: string;
                        };
                    };
                };
            };
        };
    } & {
        publications: {
            approvals: {
                ":approvalId": {
                    complete: {
                        post: {
                            body: {
                                assertion?: {
                                    id: string;
                                    rawId: string;
                                    type: "public-key";
                                    authenticatorAttachment?: "cross-platform" | "platform" | undefined;
                                    response: {
                                        clientDataJSON: string;
                                        authenticatorData: string;
                                        signature: string;
                                        userHandle?: string | undefined;
                                    };
                                    clientExtensionResults: {
                                        appid?: boolean | undefined;
                                        credProps?: {
                                            rk?: boolean | undefined;
                                        } | undefined;
                                        hmacCreateSecret?: boolean | undefined;
                                    };
                                } | undefined;
                            };
                            params: {
                                approvalId: string;
                            };
                            query: {};
                            headers: {};
                            response: {
                                200: {
                                    state: "changed" | "unchanged";
                                    publication: {
                                        publicId: string | null;
                                        publishedAt: string | null;
                                    };
                                };
                                400: {
                                    error: string;
                                };
                                401: {
                                    error: string;
                                };
                                403: {
                                    state: "assertion_invalid";
                                    error: string;
                                } | {
                                    error: string;
                                };
                                404: {
                                    error: string;
                                };
                                409: {
                                    state: "blocked";
                                    error: string;
                                    blockers: {
                                        reason: "image_unavailable" | "public_entity_image" | "public_page_reference" | "public_record_reference" | "reference_not_public" | "reference_unavailable";
                                        resource: {
                                            resourceType: "asset" | "entity" | "page" | "record";
                                            readableId: string;
                                            name: string;
                                        };
                                    }[];
                                } | {
                                    state: "approval_invalid" | "credential_changed" | "state_changed";
                                    error: string;
                                };
                                422: {
                                    type: 'validation';
                                    on: string;
                                    summary?: string;
                                    message?: string;
                                    found?: unknown;
                                    property?: string;
                                    expected?: string;
                                };
                                500: {
                                    error: string;
                                };
                            };
                        };
                    };
                };
            };
        };
    };
} & {
    api: {
        pages: {
            post: {
                body: {
                    changeMessage: string;
                    markdown: string;
                    temporalCoverage?: string | null | undefined;
                    allowDuplicate?: boolean | undefined;
                };
                params: {};
                query: {};
                headers: {};
                response: {
                    201: {
                        archivedAt: Date | null;
                        publishedAt: string | null;
                        publishedRevisionNumber: number | null;
                        readableId: string;
                        title: string;
                        excerpt: string;
                        temporalCoverage: string | null;
                        revisionNumber: number;
                        createdAt: Date;
                        updatedAt: Date;
                        markdown: string;
                        mentions: {
                            archivedAt: Date | null;
                            publishedAt: string | null;
                            readableId: string;
                            name: string;
                            description: string;
                            entityType: "location" | "organization" | "person" | null;
                            isSelf: boolean;
                            image: {
                                archivedAt: Date | null;
                                publishedAt: string | null;
                                readableId: string;
                                name: string;
                                mediaType: string;
                                extension: string | null;
                                sizeBytes: number;
                                createdAt: Date;
                                updatedAt: Date;
                            } | null;
                            createdAt: Date;
                            updatedAt: Date;
                        }[];
                        references: {
                            page: {
                                archivedAt: Date | null;
                                publishedAt: string | null;
                                publishedRevisionNumber: number | null;
                                readableId: string;
                                title: string;
                                excerpt: string;
                                temporalCoverage: string | null;
                                revisionNumber: number;
                                createdAt: Date;
                                updatedAt: Date;
                            };
                            fragment: string | null;
                        }[];
                        recordReferences: {
                            readableId: string;
                            title: string | null;
                            provider: string;
                            kind: string;
                            available: boolean;
                        }[];
                        backlinks: {
                            page: {
                                archivedAt: Date | null;
                                publishedAt: string | null;
                                publishedRevisionNumber: number | null;
                                readableId: string;
                                title: string;
                                excerpt: string;
                                temporalCoverage: string | null;
                                revisionNumber: number;
                                createdAt: Date;
                                updatedAt: Date;
                            };
                            fragment: string | null;
                        }[];
                        assetUsages: {
                            asset: {
                                archivedAt: Date | null;
                                publishedAt: string | null;
                                readableId: string;
                                name: string;
                                mediaType: string;
                                extension: string | null;
                                sizeBytes: number;
                                createdAt: Date;
                                updatedAt: Date;
                            };
                            presentation: "attachment" | "embed";
                        }[];
                        revisions: {
                            revisionNumber: number;
                            title: string;
                            temporalCoverage: string | null;
                            author: {
                                kind: "owner";
                                name: string;
                            } | {
                                kind: "mcp_client";
                                name: string;
                            };
                            createdAt: Date;
                        }[];
                    };
                    400: {
                        error: string;
                    };
                    401: {
                        error: string;
                    };
                    409: {
                        error: string;
                        nameConflict: true;
                    };
                    422: {
                        type: 'validation';
                        on: string;
                        summary?: string;
                        message?: string;
                        found?: unknown;
                        property?: string;
                        expected?: string;
                    };
                    500: {
                        error: string;
                    };
                };
            };
        };
    } & {
        pages: {
            get: {
                body: {};
                params: {};
                query: {
                    limit?: number | undefined;
                    offset?: number | undefined;
                    status?: "active" | "archived" | undefined;
                    entityReadableId?: string | undefined;
                    order?: "timeline" | undefined;
                    visibility?: "all" | "private" | "public" | undefined;
                    interval?: "with" | "without" | undefined;
                    time?: string | undefined;
                };
                headers: {};
                response: {
                    200: {
                        total: number;
                        nextOffset: number | null;
                        items: {
                            archivedAt: Date | null;
                            publishedAt: string | null;
                            publishedRevisionNumber: number | null;
                            readableId: string;
                            title: string;
                            excerpt: string;
                            temporalCoverage: string | null;
                            revisionNumber: number;
                            createdAt: Date;
                            updatedAt: Date;
                        }[];
                    };
                    400: {
                        error: string;
                    };
                    401: {
                        error: string;
                    };
                    422: {
                        type: 'validation';
                        on: string;
                        summary?: string;
                        message?: string;
                        found?: unknown;
                        property?: string;
                        expected?: string;
                    };
                };
            };
        };
    };
} & {
    api: {
        pages: {
            ":pageReadableId": {
                diff: {
                    get: {
                        body: {};
                        params: {
                            pageReadableId: string;
                        };
                        query: {
                            from: number;
                            to: number;
                        };
                        headers: {};
                        response: {
                            200: {
                                from: number;
                                to: number;
                                additions: number;
                                deletions: number;
                                hunks: {
                                    oldStart: number;
                                    oldLines: number;
                                    newStart: number;
                                    newLines: number;
                                    lines: string[];
                                }[];
                                temporalCoverage: {
                                    from: string | null;
                                    to: string | null;
                                } | null;
                            };
                            401: {
                                error: string;
                            };
                            404: {
                                error: string;
                            };
                            422: {
                                error: string;
                            };
                        };
                    };
                };
            };
        };
    } & {
        pages: {
            ":pageReadableId": {
                revisions: {
                    ":revisionNumber": {
                        get: {
                            body: {};
                            params: {
                                pageReadableId: string;
                                revisionNumber: number;
                            };
                            query: {};
                            headers: {};
                            response: {
                                200: {
                                    revisionNumber: number;
                                    markdown: string;
                                    temporalCoverage: string | null;
                                };
                                401: {
                                    error: string;
                                };
                                404: {
                                    error: string;
                                };
                                422: {
                                    type: 'validation';
                                    on: string;
                                    summary?: string;
                                    message?: string;
                                    found?: unknown;
                                    property?: string;
                                    expected?: string;
                                };
                            };
                        };
                    };
                };
            };
        };
    } & {
        pages: {
            ":pageReadableId": {
                preview: {
                    get: {
                        body: {};
                        params: {
                            pageReadableId: string;
                        };
                        query: {
                            includeArchived?: boolean | undefined;
                        };
                        headers: {};
                        response: {
                            200: {
                                archivedAt: Date | null;
                                publishedAt: string | null;
                                publishedRevisionNumber: number | null;
                                readableId: string;
                                title: string;
                                excerpt: string;
                                temporalCoverage: string | null;
                                revisionNumber: number;
                                createdAt: Date;
                                updatedAt: Date;
                                markdown: string;
                                mentions: {
                                    archivedAt: Date | null;
                                    publishedAt: string | null;
                                    readableId: string;
                                    name: string;
                                    description: string;
                                    entityType: "location" | "organization" | "person" | null;
                                    isSelf: boolean;
                                    image: {
                                        archivedAt: Date | null;
                                        publishedAt: string | null;
                                        readableId: string;
                                        name: string;
                                        mediaType: string;
                                        extension: string | null;
                                        sizeBytes: number;
                                        createdAt: Date;
                                        updatedAt: Date;
                                    } | null;
                                    createdAt: Date;
                                    updatedAt: Date;
                                }[];
                                recordReferences: {
                                    readableId: string;
                                    title: string | null;
                                    provider: string;
                                    kind: string;
                                    available: boolean;
                                }[];
                            };
                            401: {
                                error: string;
                            };
                            404: {
                                error: string;
                            };
                            422: {
                                type: 'validation';
                                on: string;
                                summary?: string;
                                message?: string;
                                found?: unknown;
                                property?: string;
                                expected?: string;
                            };
                        };
                    };
                };
            };
        };
    } & {
        pages: {
            ":pageReadableId": {
                get: {
                    body: {};
                    params: {
                        pageReadableId: string;
                    };
                    query: {
                        includeArchived?: boolean | undefined;
                    };
                    headers: {};
                    response: {
                        200: {
                            archivedAt: Date | null;
                            publishedAt: string | null;
                            publishedRevisionNumber: number | null;
                            readableId: string;
                            title: string;
                            excerpt: string;
                            temporalCoverage: string | null;
                            revisionNumber: number;
                            createdAt: Date;
                            updatedAt: Date;
                            markdown: string;
                            mentions: {
                                archivedAt: Date | null;
                                publishedAt: string | null;
                                readableId: string;
                                name: string;
                                description: string;
                                entityType: "location" | "organization" | "person" | null;
                                isSelf: boolean;
                                image: {
                                    archivedAt: Date | null;
                                    publishedAt: string | null;
                                    readableId: string;
                                    name: string;
                                    mediaType: string;
                                    extension: string | null;
                                    sizeBytes: number;
                                    createdAt: Date;
                                    updatedAt: Date;
                                } | null;
                                createdAt: Date;
                                updatedAt: Date;
                            }[];
                            references: {
                                page: {
                                    archivedAt: Date | null;
                                    publishedAt: string | null;
                                    publishedRevisionNumber: number | null;
                                    readableId: string;
                                    title: string;
                                    excerpt: string;
                                    temporalCoverage: string | null;
                                    revisionNumber: number;
                                    createdAt: Date;
                                    updatedAt: Date;
                                };
                                fragment: string | null;
                            }[];
                            recordReferences: {
                                readableId: string;
                                title: string | null;
                                provider: string;
                                kind: string;
                                available: boolean;
                            }[];
                            backlinks: {
                                page: {
                                    archivedAt: Date | null;
                                    publishedAt: string | null;
                                    publishedRevisionNumber: number | null;
                                    readableId: string;
                                    title: string;
                                    excerpt: string;
                                    temporalCoverage: string | null;
                                    revisionNumber: number;
                                    createdAt: Date;
                                    updatedAt: Date;
                                };
                                fragment: string | null;
                            }[];
                            assetUsages: {
                                asset: {
                                    archivedAt: Date | null;
                                    publishedAt: string | null;
                                    readableId: string;
                                    name: string;
                                    mediaType: string;
                                    extension: string | null;
                                    sizeBytes: number;
                                    createdAt: Date;
                                    updatedAt: Date;
                                };
                                presentation: "attachment" | "embed";
                            }[];
                            revisions: {
                                revisionNumber: number;
                                title: string;
                                temporalCoverage: string | null;
                                author: {
                                    kind: "owner";
                                    name: string;
                                } | {
                                    kind: "mcp_client";
                                    name: string;
                                };
                                createdAt: Date;
                            }[];
                        };
                        401: {
                            error: string;
                        };
                        404: {
                            error: string;
                        };
                        422: {
                            type: 'validation';
                            on: string;
                            summary?: string;
                            message?: string;
                            found?: unknown;
                            property?: string;
                            expected?: string;
                        };
                    };
                };
            };
        };
    } & {
        pages: {
            ":pageReadableId": {
                unarchive: {
                    put: {
                        body: {
                            changeMessage: string;
                        };
                        params: {
                            pageReadableId: string;
                        };
                        query: {};
                        headers: {};
                        response: {
                            204: void;
                            401: {
                                error: string;
                            };
                            404: {
                                error: string;
                            };
                            409: {
                                error: string;
                                blockers: {
                                    resourceType: "asset" | "entity" | "page";
                                    readableId: string;
                                    name: string;
                                }[];
                            };
                            422: {
                                type: 'validation';
                                on: string;
                                summary?: string;
                                message?: string;
                                found?: unknown;
                                property?: string;
                                expected?: string;
                            };
                        };
                    };
                };
            };
        };
    } & {
        pages: {
            ":pageReadableId": {
                put: {
                    body: {
                        changeMessage: string;
                        expectedRevisionNumber: number;
                        markdown: string;
                        temporalCoverage?: string | null | undefined;
                    };
                    params: {
                        pageReadableId: string;
                    };
                    query: {};
                    headers: {};
                    response: {
                        200: {
                            archivedAt: Date | null;
                            publishedAt: string | null;
                            publishedRevisionNumber: number | null;
                            readableId: string;
                            title: string;
                            excerpt: string;
                            temporalCoverage: string | null;
                            revisionNumber: number;
                            createdAt: Date;
                            updatedAt: Date;
                            markdown: string;
                            mentions: {
                                archivedAt: Date | null;
                                publishedAt: string | null;
                                readableId: string;
                                name: string;
                                description: string;
                                entityType: "location" | "organization" | "person" | null;
                                isSelf: boolean;
                                image: {
                                    archivedAt: Date | null;
                                    publishedAt: string | null;
                                    readableId: string;
                                    name: string;
                                    mediaType: string;
                                    extension: string | null;
                                    sizeBytes: number;
                                    createdAt: Date;
                                    updatedAt: Date;
                                } | null;
                                createdAt: Date;
                                updatedAt: Date;
                            }[];
                            references: {
                                page: {
                                    archivedAt: Date | null;
                                    publishedAt: string | null;
                                    publishedRevisionNumber: number | null;
                                    readableId: string;
                                    title: string;
                                    excerpt: string;
                                    temporalCoverage: string | null;
                                    revisionNumber: number;
                                    createdAt: Date;
                                    updatedAt: Date;
                                };
                                fragment: string | null;
                            }[];
                            recordReferences: {
                                readableId: string;
                                title: string | null;
                                provider: string;
                                kind: string;
                                available: boolean;
                            }[];
                            backlinks: {
                                page: {
                                    archivedAt: Date | null;
                                    publishedAt: string | null;
                                    publishedRevisionNumber: number | null;
                                    readableId: string;
                                    title: string;
                                    excerpt: string;
                                    temporalCoverage: string | null;
                                    revisionNumber: number;
                                    createdAt: Date;
                                    updatedAt: Date;
                                };
                                fragment: string | null;
                            }[];
                            assetUsages: {
                                asset: {
                                    archivedAt: Date | null;
                                    publishedAt: string | null;
                                    readableId: string;
                                    name: string;
                                    mediaType: string;
                                    extension: string | null;
                                    sizeBytes: number;
                                    createdAt: Date;
                                    updatedAt: Date;
                                };
                                presentation: "attachment" | "embed";
                            }[];
                            revisions: {
                                revisionNumber: number;
                                title: string;
                                temporalCoverage: string | null;
                                author: {
                                    kind: "owner";
                                    name: string;
                                } | {
                                    kind: "mcp_client";
                                    name: string;
                                };
                                createdAt: Date;
                            }[];
                        };
                        400: {
                            error: string;
                        };
                        401: {
                            error: string;
                        };
                        404: {
                            error: string;
                        };
                        409: {
                            error: string;
                        };
                        422: {
                            type: 'validation';
                            on: string;
                            summary?: string;
                            message?: string;
                            found?: unknown;
                            property?: string;
                            expected?: string;
                        };
                        500: {
                            error: string;
                        };
                    };
                };
            };
        };
    } & {
        pages: {
            ":pageReadableId": {
                archive: {
                    put: {
                        body: {
                            changeMessage: string;
                        };
                        params: {
                            pageReadableId: string;
                        };
                        query: {};
                        headers: {};
                        response: {
                            204: void;
                            401: {
                                error: string;
                            };
                            404: {
                                error: string;
                            };
                            409: {
                                error: string;
                            } | {
                                error: string;
                                blockers: {
                                    page: {
                                        archivedAt: Date | null;
                                        publishedAt: string | null;
                                        publishedRevisionNumber: number | null;
                                        readableId: string;
                                        title: string;
                                        excerpt: string;
                                        temporalCoverage: string | null;
                                        revisionNumber: number;
                                        createdAt: Date;
                                        updatedAt: Date;
                                    };
                                    fragment: string | null;
                                }[];
                            };
                            422: {
                                type: 'validation';
                                on: string;
                                summary?: string;
                                message?: string;
                                found?: unknown;
                                property?: string;
                                expected?: string;
                            };
                        };
                    };
                };
            };
        };
    };
} & {
    api: {
        pages: {
            ":pageReadableId": {
                revisions: {
                    ":revisionNumber": {
                        "publication-preview": {
                            get: {
                                body: {};
                                params: {
                                    pageReadableId: string;
                                    revisionNumber: number;
                                };
                                query: {};
                                headers: {};
                                response: {
                                    200: {
                                        revisionNumber: number;
                                        markdown: string;
                                        html?: string | undefined;
                                    };
                                    401: {
                                        error: string;
                                    };
                                    404: {
                                        error: string;
                                    };
                                    422: {
                                        type: 'validation';
                                        on: string;
                                        summary?: string;
                                        message?: string;
                                        found?: unknown;
                                        property?: string;
                                        expected?: string;
                                    };
                                };
                            };
                        };
                    };
                };
            };
        };
    };
} & {
    api: {
        records: {
            "filter-options": {
                get: {
                    body: {};
                    params: {};
                    query: {};
                    headers: {};
                    response: {
                        200: {
                            providers: string[];
                            kinds: string[];
                        };
                        401: {
                            error: string;
                        };
                        422: {
                            type: 'validation';
                            on: string;
                            summary?: string;
                            message?: string;
                            found?: unknown;
                            property?: string;
                            expected?: string;
                        };
                    };
                };
            };
        };
    } & {
        records: {
            get: {
                body: {};
                params: {};
                query: {
                    limit?: number | undefined;
                    offset?: number | undefined;
                    visibility?: "all" | "private" | "public" | undefined;
                    provider?: string | undefined;
                    kind?: string | undefined;
                    createdFrom?: Date | undefined;
                    createdTo?: Date | undefined;
                    updatedFrom?: Date | undefined;
                    updatedTo?: Date | undefined;
                };
                headers: {};
                response: {
                    200: {
                        filterOptions: {
                            providers: string[];
                            kinds: string[];
                        };
                        items: {
                            publishedAt: string | null;
                            readableId: string;
                            title: string;
                            source: {
                                provider: string;
                                kind: string;
                                id: string;
                                url: string | null;
                            };
                            sourceCreatedAt: string | null;
                            sourceUpdatedAt: string | null;
                            sourceOccurredAt: string | null;
                            createdAt: Date;
                            updatedAt: Date;
                        }[];
                        nextOffset: number | null;
                    };
                    400: {
                        error: string;
                    };
                    401: {
                        error: string;
                    };
                    422: {
                        type: 'validation';
                        on: string;
                        summary?: string;
                        message?: string;
                        found?: unknown;
                        property?: string;
                        expected?: string;
                    };
                };
            };
        };
    };
} & {
    api: {
        records: {
            post: {
                body: {
                    changeMessage: string;
                    source: {
                        provider: string;
                        kind: string;
                        id: string;
                        url: string | null;
                    };
                    title: string;
                    body: string;
                    sourceOccurredAt: string | null;
                    sourceCreatedAt: string | null;
                    sourceUpdatedAt: string | null;
                };
                params: {};
                query: {};
                headers: {};
                response: {
                    200: {
                        state: "created" | "stale" | "unchanged" | "updated";
                        readableId: string;
                    };
                    400: {
                        error: string;
                    };
                    401: {
                        error: string;
                    };
                    409: {
                        error: string;
                    };
                    422: {
                        type: 'validation';
                        on: string;
                        summary?: string;
                        message?: string;
                        found?: unknown;
                        property?: string;
                        expected?: string;
                    };
                };
            };
        };
    };
} & {
    api: {
        records: {
            ":recordReadableId": {
                get: {
                    body: {};
                    params: {
                        recordReadableId: string;
                    };
                    query: {};
                    headers: {};
                    response: {
                        200: {
                            publishedAt: string | null;
                            readableId: string;
                            title: string;
                            source: {
                                provider: string;
                                kind: string;
                                id: string;
                                url: string | null;
                            };
                            sourceCreatedAt: string | null;
                            sourceUpdatedAt: string | null;
                            sourceOccurredAt: string | null;
                            createdAt: Date;
                            updatedAt: Date;
                            body: string;
                            backlinks: {
                                archivedAt: Date | null;
                                publishedAt: string | null;
                                publishedRevisionNumber: number | null;
                                readableId: string;
                                title: string;
                                excerpt: string;
                                temporalCoverage: string | null;
                                revisionNumber: number;
                                createdAt: Date;
                                updatedAt: Date;
                            }[];
                        };
                        401: {
                            error: string;
                        };
                        404: {
                            error: string;
                        };
                        422: {
                            type: 'validation';
                            on: string;
                            summary?: string;
                            message?: string;
                            found?: unknown;
                            property?: string;
                            expected?: string;
                        };
                    };
                };
            };
        };
    };
} & {
    api: {
        syncs: {
            managed: {};
        };
    } & {
        syncs: {
            managed: {
                get: {
                    body: {};
                    params: {};
                    query: {};
                    headers: {};
                    response: {
                        200: {
                            id: string;
                            name: string;
                            description: string;
                            apiKeySetupUrl: string | null;
                            oauthApp: {
                                configured: boolean;
                                callbackUrl: string;
                                createAppUrl: string | null;
                                automaticRegistration: boolean;
                            } | null;
                            account: {
                                name: string | null;
                                status: "connected" | "disconnected" | "error";
                            };
                            syncs: {
                                key: string;
                                name: string;
                                description: string;
                                provider: string;
                                kinds: string[];
                                state: "disconnected" | "error" | "paused" | "ready" | "reprocess-required" | "setup-required" | "syncing";
                                lastSyncedAt: string | null;
                                message: string;
                            }[];
                        }[];
                        400: {
                            error: string;
                        };
                        401: {
                            error: string;
                        };
                        403: {
                            error: string;
                        };
                        404: {
                            error: string;
                        };
                        422: {
                            type: 'validation';
                            on: string;
                            summary?: string;
                            message?: string;
                            found?: unknown;
                            property?: string;
                            expected?: string;
                        };
                    };
                };
            };
        };
    } & {
        syncs: {
            managed: {
                providers: {
                    ":providerId": {
                        "api-key": {
                            post: {
                                body: {
                                    changeMessage: string;
                                    apiKey: string;
                                };
                                params: {
                                    providerId: string;
                                };
                                query: {};
                                headers: {};
                                response: {
                                    200: null;
                                    400: {
                                        error: string;
                                    };
                                    401: {
                                        error: string;
                                    };
                                    403: {
                                        error: string;
                                    };
                                    404: {
                                        error: string;
                                    };
                                    422: {
                                        type: 'validation';
                                        on: string;
                                        summary?: string;
                                        message?: string;
                                        found?: unknown;
                                        property?: string;
                                        expected?: string;
                                    };
                                };
                            };
                        };
                    };
                };
            };
        };
    } & {
        syncs: {
            managed: {
                providers: {
                    ":providerId": {
                        app: {
                            post: {
                                body: {
                                    changeMessage: string;
                                    clientId: string;
                                    clientSecret: string;
                                };
                                params: {
                                    providerId: string;
                                };
                                query: {};
                                headers: {};
                                response: {
                                    200: null;
                                    400: {
                                        error: string;
                                    };
                                    401: {
                                        error: string;
                                    };
                                    403: {
                                        error: string;
                                    };
                                    404: {
                                        error: string;
                                    };
                                    422: {
                                        type: 'validation';
                                        on: string;
                                        summary?: string;
                                        message?: string;
                                        found?: unknown;
                                        property?: string;
                                        expected?: string;
                                    };
                                };
                            };
                        };
                    };
                };
            };
        };
    } & {
        syncs: {
            managed: {
                providers: {
                    ":providerId": {
                        connect: {
                            post: {
                                body: {
                                    changeMessage: string;
                                };
                                params: {
                                    providerId: string;
                                };
                                query: {};
                                headers: {};
                                response: {
                                    200: {
                                        authorizationUrl: string | null;
                                    };
                                    400: {
                                        error: string;
                                    };
                                    401: {
                                        error: string;
                                    };
                                    403: {
                                        error: string;
                                    };
                                    404: {
                                        error: string;
                                    };
                                    422: {
                                        type: 'validation';
                                        on: string;
                                        summary?: string;
                                        message?: string;
                                        found?: unknown;
                                        property?: string;
                                        expected?: string;
                                    };
                                };
                            };
                        };
                    };
                };
            };
        };
    } & {
        syncs: {
            managed: {
                providers: {
                    ":providerId": {
                        reauthorize: {
                            post: {
                                body: {
                                    changeMessage: string;
                                };
                                params: {
                                    providerId: string;
                                };
                                query: {};
                                headers: {};
                                response: {
                                    200: {
                                        authorizationUrl: string;
                                    };
                                    400: {
                                        error: string;
                                    };
                                    401: {
                                        error: string;
                                    };
                                    403: {
                                        error: string;
                                    };
                                    404: {
                                        error: string;
                                    };
                                    422: {
                                        type: 'validation';
                                        on: string;
                                        summary?: string;
                                        message?: string;
                                        found?: unknown;
                                        property?: string;
                                        expected?: string;
                                    };
                                };
                            };
                        };
                    };
                };
            };
        };
    } & {
        syncs: {
            managed: {
                ":key": {
                    post: {
                        body: {
                            changeMessage: string;
                            action: "pause" | "resume" | "resync" | "run";
                        };
                        params: {
                            key: string;
                        };
                        query: {};
                        headers: {};
                        response: {
                            200: null;
                            400: {
                                error: string;
                            };
                            401: {
                                error: string;
                            };
                            403: {
                                error: string;
                            };
                            404: {
                                error: string;
                            };
                            422: {
                                type: 'validation';
                                on: string;
                                summary?: string;
                                message?: string;
                                found?: unknown;
                                property?: string;
                                expected?: string;
                            };
                        };
                    };
                };
            };
        };
    };
} & {
    api: {
        "api-keys": {
            get: {
                body: {};
                params: {};
                query: {};
                headers: {};
                response: {
                    200: {
                        items: {
                            readableId: string;
                            name: string;
                            createdAt: string;
                            revokedAt: string | null;
                        }[];
                    };
                    400: {
                        error: string;
                    };
                    401: {
                        error: string;
                    };
                    403: {
                        error: string;
                    };
                    404: {
                        error: string;
                    };
                    422: {
                        type: 'validation';
                        on: string;
                        summary?: string;
                        message?: string;
                        found?: unknown;
                        property?: string;
                        expected?: string;
                    };
                };
            };
        };
    } & {
        "api-keys": {
            post: {
                body: {
                    name: string;
                    changeMessage: string;
                };
                params: {};
                query: {};
                headers: {};
                response: {
                    201: {
                        key: {
                            readableId: string;
                            name: string;
                            createdAt: string;
                            revokedAt: string | null;
                        };
                        apiKey: string;
                    };
                    400: {
                        error: string;
                    };
                    401: {
                        error: string;
                    };
                    403: {
                        error: string;
                    };
                    404: {
                        error: string;
                    };
                    409: {
                        error: string;
                    };
                    422: {
                        type: 'validation';
                        on: string;
                        summary?: string;
                        message?: string;
                        found?: unknown;
                        property?: string;
                        expected?: string;
                    };
                };
            };
        };
    } & {
        "api-keys": {
            ":keyReadableId": {
                revoke: {
                    put: {
                        body: {
                            changeMessage: string;
                        };
                        params: {
                            keyReadableId: string;
                        };
                        query: {};
                        headers: {};
                        response: {
                            204: void;
                            400: {
                                error: string;
                            };
                            401: {
                                error: string;
                            };
                            403: {
                                error: string;
                            };
                            404: {
                                error: string;
                            };
                            422: {
                                type: 'validation';
                                on: string;
                                summary?: string;
                                message?: string;
                                found?: unknown;
                                property?: string;
                                expected?: string;
                            };
                        };
                    };
                };
            };
        };
    };
} & {
    api: {
        profile: {
            post: {
                body: {
                    changeMessage: string;
                    name: string;
                    description: string;
                    allowDuplicate?: boolean | undefined;
                };
                params: {};
                query: {};
                headers: {};
                response: {
                    201: {
                        selfEntity: {
                            archivedAt: Date | null;
                            publishedAt: string | null;
                            readableId: string;
                            name: string;
                            description: string;
                            entityType: "location" | "organization" | "person" | null;
                            isSelf: boolean;
                            image: {
                                archivedAt: Date | null;
                                publishedAt: string | null;
                                readableId: string;
                                name: string;
                                mediaType: string;
                                extension: string | null;
                                sizeBytes: number;
                                createdAt: Date;
                                updatedAt: Date;
                            } | null;
                            createdAt: Date;
                            updatedAt: Date;
                        };
                    };
                    401: {
                        error: string;
                    };
                    409: {
                        error: string;
                        nameConflict: true;
                    } | {
                        error: string;
                    };
                    422: {
                        type: 'validation';
                        on: string;
                        summary?: string;
                        message?: string;
                        found?: unknown;
                        property?: string;
                        expected?: string;
                    };
                };
            };
        };
    } & {
        profile: {
            get: {
                body: {};
                params: {};
                query: {};
                headers: {};
                response: {
                    200: {
                        selfEntity: {
                            archivedAt: Date | null;
                            publishedAt: string | null;
                            readableId: string;
                            name: string;
                            description: string;
                            entityType: "location" | "organization" | "person" | null;
                            isSelf: boolean;
                            image: {
                                archivedAt: Date | null;
                                publishedAt: string | null;
                                readableId: string;
                                name: string;
                                mediaType: string;
                                extension: string | null;
                                sizeBytes: number;
                                createdAt: Date;
                                updatedAt: Date;
                            } | null;
                            createdAt: Date;
                            updatedAt: Date;
                        };
                    };
                    401: {
                        error: string;
                    };
                    404: {
                        error: string;
                    };
                    422: {
                        type: 'validation';
                        on: string;
                        summary?: string;
                        message?: string;
                        found?: unknown;
                        property?: string;
                        expected?: string;
                    };
                };
            };
        };
    };
} & {
    api: {
        history: {
            get: {
                body: {};
                params: {};
                query: {
                    resourceType?: "asset" | "entity" | "page" | "record" | undefined;
                    limit?: number | undefined;
                    cursor?: string | undefined;
                };
                headers: {};
                response: {
                    200: {
                        items: {
                            sequence: number;
                            resourceType: "asset" | "entity" | "page" | "record";
                            readableId: string;
                            name: string;
                            action: "archived" | "created" | "deleted" | "unarchived" | "updated";
                            message: string;
                            clientName: string | null;
                            details: string[];
                            pageRevisionNumber: number | null;
                            createdAt: Date;
                            available: boolean;
                        }[];
                        nextCursor: string | null;
                    };
                    400: {
                        error: string;
                    };
                    401: {
                        error: string;
                    };
                    422: {
                        type: 'validation';
                        on: string;
                        summary?: string;
                        message?: string;
                        found?: unknown;
                        property?: string;
                        expected?: string;
                    };
                };
            };
        };
    };
} & {
    api: {
        health: {
            get: {
                body: unknown;
                params: {};
                query: unknown;
                headers: unknown;
                response: {
                    200: {
                        status: "ok";
                        uptime: number;
                    };
                    422: {
                        type: 'validation';
                        on: string;
                        summary?: string;
                        message?: string;
                        found?: unknown;
                        property?: string;
                        expected?: string;
                    };
                };
            };
        };
    };
};
export declare const passkeyPlugin: {
    id: string;
    endpoints: {
        beginPasskeyChange: import("better-auth").StrictEndpoint<"/passkey/begin-change", {
            method: "POST";
            body: import("zod").ZodDiscriminatedUnion<[import("zod").ZodObject<{
                action: import("zod").ZodLiteral<"add">;
                registrationChallenge: import("zod").ZodBase64URL;
                name: import("zod").ZodString;
            }, import("zod/v4/core").$strip>, import("zod").ZodObject<{
                action: import("zod").ZodLiteral<"remove">;
                id: import("zod").ZodString;
            }, import("zod/v4/core").$strip>], "action">;
        }, import("@simplewebauthn/server").PublicKeyCredentialRequestOptionsJSON>;
        approvePasskeyChange: import("better-auth").StrictEndpoint<"/passkey/approve-change", {
            method: "POST";
            body: import("zod").ZodObject<{
                challenge: import("zod").ZodBase64URL;
                assertion: import("zod").ZodObject<{
                    id: import("zod").ZodBase64URL;
                    rawId: import("zod").ZodBase64URL;
                    type: import("zod").ZodLiteral<"public-key">;
                    response: import("zod").ZodObject<{
                        clientDataJSON: import("zod").ZodBase64URL;
                        authenticatorData: import("zod").ZodBase64URL;
                        signature: import("zod").ZodBase64URL;
                        userHandle: import("zod").ZodOptional<import("zod").ZodString>;
                    }, import("zod/v4/core").$strip>;
                    clientExtensionResults: import("zod").ZodObject<{
                        appid: import("zod").ZodOptional<import("zod").ZodBoolean>;
                    }, import("zod/v4/core").$strip>;
                }, import("zod/v4/core").$strip>;
            }, import("zod/v4/core").$strip>;
        }, {
            token: `${string}-${string}-${string}-${string}-${string}`;
        }>;
    };
};

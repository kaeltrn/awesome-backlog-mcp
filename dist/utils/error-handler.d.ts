export declare function handleApiError(error: unknown): string;
/** Tool result flagged as failed, so MCP clients do not treat the text as a successful answer. */
export declare function errorResult(message: string): {
    isError: boolean;
    content: {
        type: "text";
        text: string;
    }[];
};
export declare function apiErrorResult(error: unknown): {
    isError: boolean;
    content: {
        type: "text";
        text: string;
    }[];
};
//# sourceMappingURL=error-handler.d.ts.map
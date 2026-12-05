/** Descriptions can be a page long, and every word takes up the agent's context. */
export const shorten = (text: string) => (text.length > 160 ? `${text.slice(0, 159)}…` : text);

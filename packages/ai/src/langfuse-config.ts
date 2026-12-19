/** True when both Langfuse keys are set, which is what turns its prompts and tracing on. */
export function isLangfuseConfigured(): boolean {
  const publicKey = process.env.LANGFUSE_PUBLIC_KEY;
  const secretKey = process.env.LANGFUSE_SECRET_KEY;

  return Boolean(publicKey && secretKey);
}

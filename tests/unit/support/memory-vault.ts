/** The part of the secret vault the approval PIN uses, in memory: no key file is written. */
export function memoryVault() {
  const values = new Map<string, string>();
  return {
    values,
    exists: async (name: string) => values.has(name),
    retrieve: async (name: string) => values.get(name)!,
    store: async (name: string, value: string) => void values.set(name, value),
    delete: async (name: string) => void values.delete(name),
  };
}

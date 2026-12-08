/** Resolve current-user permissions through the database RBAC function.
 * Call with a Supabase client carrying the caller's JWT, never a service-role client.
 */
export async function hasPermission(
  userClient: { rpc: (name: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: unknown }> },
  permissionKey: string,
): Promise<boolean> {
  if (!permissionKey || !/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/.test(permissionKey)) {
    throw new Error('Invalid permission key.');
  }
  const { data, error } = await userClient.rpc('has_permission', { p_permission_key: permissionKey });
  if (error) throw error;
  return data === true;
}

export async function requirePermission(
  userClient: { rpc: (name: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: unknown }> },
  permissionKey: string,
): Promise<void> {
  if (!await hasPermission(userClient, permissionKey)) {
    throw new Error(`Permission denied: ${permissionKey}`);
  }
}


/** Return true when the caller holds at least one permission in the list.
 * The caller client must carry the end-user JWT; do not pass a service-role client.
 */
export async function hasAnyPermission(
  userClient: { rpc: (name: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: unknown }> },
  permissionKeys: string[],
): Promise<boolean> {
  if (!Array.isArray(permissionKeys) || permissionKeys.length === 0 || permissionKeys.some((key) =>
    typeof key !== "string" || !/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/.test(key)
  )) {
    throw new Error("Invalid permission list.");
  }
  const { data, error } = await userClient.rpc("has_any_permission", { p_permission_keys: permissionKeys });
  if (error) throw error;
  return data === true;
}

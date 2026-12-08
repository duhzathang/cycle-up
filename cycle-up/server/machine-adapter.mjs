// Server-side boundary. A vendor adapter must enforce authorization and use
// the appliance's official, interlocked start operation.
export function dryEligibility(machine, now = Date.now()) {
  if (!machine || machine.mode !== 'verified' || !machine.model ||
      !Number.isFinite(machine.observedAt) || machine.observedAt > now ||
      now - machine.observedAt > 15_000 || machine.online !== true) {
    return 'Verified, current machine status is unavailable.';
  }
  if (machine.remoteDrySupported !== true || machine.localRemoteEnabled !== true ||
      machine.interlocksReady !== true) {
    return 'Remote dry is unavailable until the appliance reports all required permissions and interlocks.';
  }
  if (machine.kind === 'combo' && machine.phase === 'wash_complete' && machine.washedLoadPresent === true) return null;
  if (machine.kind === 'dryer' && machine.phase === 'idle' && machine.locallyVerifiedLoaded === true) return null;
  return 'The appliance has not confirmed an eligible load.';
}

export async function requestRemoteDry(adapter, { accountId, deviceId, requestId }) {
  if (!accountId || !deviceId || !requestId) throw new TypeError('Account, device and request identifiers are required.');
  const request = { accountId, deviceId, requestId };
  const machine = await adapter.readAuthorizedDevice(request);
  const reason = dryEligibility(machine);
  if (reason) return { accepted: false, reason };
  if (!machine.revision) return { accepted: false, reason: 'Machine state cannot be verified at command time.' };
  // The adapter must revalidate the reported revision and local safety state
  // atomically with command acceptance, or reject the request.
  return adapter.startDryIfEligible({ ...request, revision: machine.revision });
}

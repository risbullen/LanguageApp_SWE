/**
 * privacyService: GDPR rights and privacy rules in one place. Data map: docs/DATA_INVENTORY.md.
 *
 *  - Right of access / portability (Art. 15, 20): exportUserData() downloads the learner's whole root as JSON.
 *  - Right to erasure (Art. 17): deleteAccount() runs the server cascade stub, the auth provider's delete,
 *    then wipes the local copy (and the whole device's app data when the last learner goes).
 *  - Rules kept in code (tested in src/engine/v19.test.ts):
 *      voice recordings live in memory only, for "hear yourself", and are never stored or uploaded;
 *      speech recognition is the browser's own (Chrome sends audio to Google for this; disclosed in the policy);
 *      no console.* except services/log.ts, which only takes opaque codes and ids;
 *      browser storage is touched only by services/storage.ts.
 */
import { APP_VERSION } from '../version';
import { appConfig } from '../config/app';
import { authAdapter } from './auth';
import { logEvent } from './log';
import { storageService, type DeleteReport, type UserExport } from './storage';

const app = () => ({ name: appConfig.name, version: APP_VERSION });

export const privacyService = {
  async exportUserData(uid: string): Promise<UserExport> {
    const data = await storageService.exportUserData(uid, app());
    logEvent('privacy.exported');
    return data;
  },
  async deleteAccount(uid: string): Promise<DeleteReport> {
    await authAdapter.deleteAccount();
    const report = await storageService.deleteAllUserData(uid);
    logEvent('privacy.deleted', { deviceWiped: report.deviceWiped });
    return report;
  },
};

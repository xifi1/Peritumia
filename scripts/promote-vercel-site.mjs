import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { setTimeout } from 'node:timers/promises';

// Use the team-scoped API: CLI promote currently looks up a personal user even
// when deployment authentication is valid for the selected team.
export async function promoteSite({ result, projectId, teamId, sha, token }, fetcher = fetch, pause = setTimeout) {
  const deployment = result.deployment ?? result;
  assert.match(deployment.id, /^dpl_[a-zA-Z0-9]+$/);
  assert.match(projectId, /^prj_[a-zA-Z0-9]+$/);
  assert.match(teamId, /^team_[a-zA-Z0-9]+$/);
  assert.match(sha, /^[a-f0-9]{40}$/);
  assert.ok(token, 'VERCEL_TOKEN is required');
  const api = async (path, method = 'GET') => {
    const response = await fetcher(`https://api.vercel.com${path}?teamId=${teamId}`, {
      method,
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      ...(method === 'POST' ? { body: '{}' } : {}),
      signal: AbortSignal.timeout(30000),
    });
    if (!response.ok) throw new Error(`Vercel ${method} ${path}: HTTP ${response.status}`);
    const body = await response.text();
    return body ? JSON.parse(body) : null;
  };
  const actual = await api(`/v13/deployments/${deployment.id}`);
  assert.equal(actual.projectId, projectId, 'Unexpected Vercel project');
  assert.equal(actual.meta?.githubCommitSha, sha, 'Unexpected deployed commit');
  assert.equal(actual.target, 'production');
  assert.equal(actual.readyState, 'READY');
  await api(`/v10/projects/${projectId}/promote/${deployment.id}`, 'POST');
  for (let attempt = 0; attempt < 60; attempt++) {
    const project = await api(`/v9/projects/${projectId}`);
    const job = project.lastAliasRequest;
    if (job?.toDeploymentId === deployment.id && job.jobStatus === 'failed') {
      throw new Error('Vercel could not assign the production domains');
    }
    if (project.targets?.production?.id === deployment.id &&
        !['pending', 'in-progress'].includes(job?.jobStatus)) return deployment.id;
    await pause(2000);
  }
  throw new Error('Vercel production promotion did not complete within two minutes');
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try {
    const id = await promoteSite({
      result: JSON.parse(readFileSync(process.argv[2], 'utf8')),
      projectId: process.env.VERCEL_PROJECT_ID,
      teamId: process.env.VERCEL_ORG_ID,
      sha: process.env.DEPLOY_SHA,
      token: process.env.VERCEL_TOKEN,
    });
    console.log(`Production promotion verified: ${id}`);
  } catch (error) {
    console.error(error instanceof Error ? error.message : 'Vercel promotion failed');
    process.exitCode = 1;
  }
}

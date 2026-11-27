import { test } from '@playwright/test';
import { apiBaseUrl, apiRequestHeaders, adminCredentials, loginByApi } from '../../helpers/auth';

const SMOKE = /^(deploy-|smoke-|t20-acceptance|t20-app|t20-svc|bizscope-smoke|service-smoke)/;
const SMOKE_HOSTNAME = /^(deploy-|smoke-|t20-acceptance)/;

test('clean smoke data', async ({ request }) => {
  test.setTimeout(180_000);
  const login = await loginByApi(request, adminCredentials);
  const headers = apiRequestHeaders(login);
  const get = async (path: string) => {
    const response = await request.get(`${apiBaseUrl}${path}`, { headers });
    const payload = await response.json();
    return payload.data;
  };
  const del = async (path: string) => {
    const response = await request.delete(`${apiBaseUrl}${path}`, { headers });
    return `${response.status()}`;
  };

  const tasks = (await get('/business/deploy/tasks?page=1&pageSize=200')).items ?? [];
  const packages = (await get('/business/deploy/packages?page=1&pageSize=200')).items ?? [];
  const services = (await get('/business/service/services?page=1&pageSize=200')).items ?? [];
  const applications = (await get('/business/service/applications?page=1&pageSize=200')).items ?? [];
  const instances = (await get('/business/service/instances?page=1&pageSize=200')).items ?? [];
  const hosts = (await get('/business/cmdb/hosts?page=1&pageSize=200')).items ?? [];
  const scopes = (await get('/business/bizscope/list?page=1&pageSize=200')).items ?? [];

  const smokeTasks = tasks.filter((row: { name: string }) => SMOKE.test(row.name));
  const smokePackages = packages.filter((row: { name: string }) => SMOKE.test(row.name));
  const smokeServices = services.filter((row: { code: string }) => SMOKE.test(row.code));
  const smokeApps = applications.filter((row: { code: string }) => SMOKE.test(row.code));
  const smokeInstances = instances.filter((row: { serviceCode?: string }) => SMOKE.test(row.serviceCode ?? ''));
  const smokeHosts = hosts.filter(
    (row: { hostname: string; ip: string }) =>
      SMOKE_HOSTNAME.test(row.hostname) ||
      /^(127\.0\.0\.|10\.244\.)/.test(row.ip),
  );
  const smokeScopes = scopes.filter(
    (row: { code: string; name: string }) => SMOKE.test(row.code) || SMOKE.test(row.name),
  );

  test.info().annotations.push({
    type: 'cleanup-plan',
    description: JSON.stringify({
      tasks: smokeTasks.length,
      packages: smokePackages.length,
      services: smokeServices.length,
      applications: smokeApps.length,
      instances: smokeInstances.length,
      hosts: smokeHosts.length,
      scopes: smokeScopes.length,
      totals: {
        tasks: tasks.length,
        packages: packages.length,
        services: services.length,
        applications: applications.length,
        instances: instances.length,
        hosts: hosts.length,
        scopes: scopes.length,
      },
    }),
  });

  for (const row of smokeTasks) {
    await del(`/business/deploy/tasks/${row.id}`);
  }
  for (const row of smokeInstances) {
    await del(`/business/service/instances/${row.id}`);
  }
  for (const row of smokeServices) {
    await del(`/business/service/services/${row.id}`);
  }
  for (const row of smokeApps) {
    await del(`/business/service/applications/${row.id}`);
  }
  for (const row of smokePackages) {
    await del(`/business/deploy/packages/${row.id}`);
  }
  for (const row of smokeHosts) {
    await del(`/business/cmdb/hosts/${row.id}`);
  }
  for (const row of smokeScopes) {
    await del(`/business/bizscope/${row.id}`);
  }

  const after = {
    tasks: (await get('/business/deploy/tasks?page=1&pageSize=200')).items?.length,
    packages: (await get('/business/deploy/packages?page=1&pageSize=200')).items?.length,
    services: (await get('/business/service/services?page=1&pageSize=200')).items?.length,
    applications: (await get('/business/service/applications?page=1&pageSize=200')).items?.length,
    instances: (await get('/business/service/instances?page=1&pageSize=200')).items?.length,
    hosts: (await get('/business/cmdb/hosts?page=1&pageSize=200')).items?.length,
    scopes: (await get('/business/bizscope/list?page=1&pageSize=200')).items?.length,
  };
  test.info().annotations.push({ type: 'cleanup-after', description: JSON.stringify(after) });
});

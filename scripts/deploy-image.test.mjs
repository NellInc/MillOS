import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

it('uses the lower-case image and canonical semver tag published by Docker metadata', () => {
  const workflow = (name) => readFileSync(`.github/workflows/${name}.yml`, 'utf8');
  expect(workflow('docker')).toContain('type=semver,pattern={{version}}');
  const deploy = workflow('deploy-k8s');
  expect(deploy).toContain(
    'IMAGE_NAME="${IMAGE_REGISTRY}/${GITHUB_REPO,,}/scada-proxy:${INPUT_VERSION#v}"'
  );
  expect(deploy).toContain('kustomize edit set image millos/scada-proxy="$IMAGE_NAME"');
});

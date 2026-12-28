import 'reflect-metadata';
import { describe, expect, it } from 'vitest';
import { SecurityGroup } from '../../../helpers/security';
import { typedSecurityGroups } from '../../../helpers/security-groups';
import ApiKey from './api-key';

describe('ApiKey.asAuthUser', () => {
  it('gives a till key only the till role', () => {
    const key = Object.assign(new ApiKey(), { key: 'k', till: { id: 4, name: 'Bar left' } });
    expect(key.asAuthUser()).toMatchObject({
      id: 'till4',
      name: 'Bar left',
      tillId: 4,
      roles: [SecurityGroup.TILL_SUBSCRIBER],
    });
  });
});

describe('security groups', () => {
  it('keeps tills out of the shared subscriber sections', () => {
    const open = Object.entries(typedSecurityGroups).filter(([, sections]) =>
      Object.values<SecurityGroup[] | undefined>(sections).some((groups) =>
        groups?.includes(SecurityGroup.TILL_SUBSCRIBER),
      ),
    );
    expect(open.map(([name]) => name)).toEqual(['tills']);
  });
});

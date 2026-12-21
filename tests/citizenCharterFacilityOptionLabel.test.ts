import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CITIZEN_CHARTER_FACILITIES,
  CITIZEN_CHARTER_FACILITY_OPTIONS,
  CITIZEN_CHARTER_WEBSITE_SOCIAL_MEDIA_KEY,
  getCitizenCharterFacilityOptionLabel,
} from '../src/data/citizenCharter';

test('facility first-option labels follow the Website, Social Media stable key', () => {
  assert.equal(
    CITIZEN_CHARTER_FACILITIES.find(({ key }) => key === CITIZEN_CHARTER_WEBSITE_SOCIAL_MEDIA_KEY)?.label,
    'Website, Social Media'
  );

  for (const facility of CITIZEN_CHARTER_FACILITIES) {
    const expectedLabel = facility.key === CITIZEN_CHARTER_WEBSITE_SOCIAL_MEDIA_KEY ? 'छ/अद्यावधिक' : 'छ';
    assert.equal(
      getCitizenCharterFacilityOptionLabel(facility.key, CITIZEN_CHARTER_FACILITY_OPTIONS[0]),
      expectedLabel,
      facility.label
    );
    for (const option of CITIZEN_CHARTER_FACILITY_OPTIONS.slice(1)) {
      assert.equal(getCitizenCharterFacilityOptionLabel(facility.key, option), option);
    }
  }
});

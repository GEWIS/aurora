import passport from 'passport';
import { Strategy as CustomStrategy } from 'passport-custom';
import { HttpStatusCode } from 'axios';
import { HttpApiException } from '../../../helpers/custom-error';
import { getDataSource } from '../../../database';
import { ApiKey } from '../entities';

passport.use(
  'apikey',
  new CustomStrategy(async (req, callback) => {
    const key: unknown = req.body?.key;
    if (typeof key !== 'string' || key === '') {
      callback(
        new HttpApiException(HttpStatusCode.BadRequest, 'Missing or invalid API Key'),
        undefined,
      );
      return;
    }

    const identity = await getDataSource()
      .getRepository(ApiKey)
      .findOne({
        where: { key },
        relations: {
          audio: true,
          lightsController: true,
          screen: true,
          till: true,
          integrationUser: true,
        },
      });
    if (!identity) {
      callback(new HttpApiException(HttpStatusCode.NotFound, 'Key not found'), undefined);
      return;
    }

    callback(null, identity.asAuthUser());
  }),
);

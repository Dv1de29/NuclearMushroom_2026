import { createAsyncThunk } from '@reduxjs/toolkit';

import { getUser, toUser } from '@/services/api/profile.api';

/** Loads the current user from the API into the `user` slice. */
export const fetchUser = createAsyncThunk('user/fetchUser', async () => toUser(await getUser()));

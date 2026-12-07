from fastapi import APIRouter, Request

from restaurant_backend.api.dependencies import DB, CurrentUser, commit
from restaurant_backend.modules.ordering import accounts
from restaurant_backend.modules.ordering.accounts_schemas import AccountsInput, TransferInput
from restaurant_backend.services import auth

router = APIRouter(prefix="/api/restaurants/{rid}", tags=["accounts"])


@router.get("/floor-visits/{vid}/accounts")
def get_accounts(rid: str, vid: str, db: DB, user: CurrentUser):
    auth.authorize(user, rid, auth.SERVICE)
    return accounts.view(db, rid, vid)


@router.put("/floor-visits/{vid}/accounts")
async def save_accounts(rid: str, vid: str, data: AccountsInput, request: Request, db: DB, user: CurrentUser):
    auth.authorize(user, rid, auth.SERVICE)
    result = accounts.save(db, rid, vid, data, user)
    await commit(request, db, rid, "orders")
    return result


@router.post("/orders/{oid}/transfer")
async def transfer_order(
    rid: str, oid: str, data: TransferInput, request: Request, db: DB, user: CurrentUser
):
    auth.authorize(user, rid, auth.MANAGE)
    result = accounts.transfer(db, rid, oid, data, user)
    await commit(request, db, rid, "orders")
    return result

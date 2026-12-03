from fastapi import HTTPException


def api_error(status_code: int, code: str, message: str, headers: dict | None = None) -> HTTPException:
    """Business errors share one body: {"detail": {"code": ..., "message": ...}}."""
    return HTTPException(status_code, detail={"code": code, "message": message}, headers=headers)

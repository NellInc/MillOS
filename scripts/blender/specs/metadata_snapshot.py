"""Publish UTF-8 metadata without truncating the previous snapshot on failure."""

import os
import stat
from pathlib import Path
from uuid import uuid4


def publish_metadata(path, text):
    target = Path(path).absolute()
    try:
        # A concurrent rename can leave lstat observing the unlinked old inode.
        for _ in range(4):
            current = target.lstat()
            if current.st_nlink:
                break
    except FileNotFoundError:
        current = None
    if current and (not stat.S_ISREG(current.st_mode) or current.st_nlink != 1
                    or not os.access(target, os.W_OK)):
        raise OSError(f"Cannot safely replace {target}")
    temporary = target.with_name(f".{target.name}.{uuid4().hex}.tmp")
    stream = temporary.open("x", encoding="utf-8")
    try:
        with stream:
            if current:
                temporary.chmod(stat.S_IMODE(current.st_mode) & 0o777)
            if stream.write(text) != len(text):
                raise OSError(f"Short metadata write for {target}")
            stream.flush()
            os.fsync(stream.fileno())
        os.replace(temporary, target)
    except BaseException:
        temporary.unlink(missing_ok=True)
        raise

from pathlib import Path
from setuptools import setup, find_packages

req_file = Path(__file__).parent / "requirements.txt"
requirements = [
    line.strip()
    for line in req_file.read_text(encoding="utf-8").splitlines()
    if line.strip() and not line.strip().startswith("#")
]

setup(
    name="raksh_path",
    version="3.0.0",
    packages=find_packages(),
    install_requires=requirements,
)

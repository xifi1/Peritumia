// The upstream font and cache helpers require a separate session for
// their unprivileged child. Always fork before setsid and wait for it.
#include <errno.h>
#include <sys/wait.h>
#include <unistd.h>
int main(int argc, char **argv) {
    if (argc < 2) return 2;
    pid_t pid = fork();
    if (pid == -1) return 125;
    if (pid == 0) {
        if (setsid() == -1) _exit(125);
        execvp(argv[1], argv + 1);
        _exit(126);
    }
    int status;
    while (waitpid(pid, &status, 0) < 0) {
        if (errno != EINTR) return 125;
    }
    return WIFEXITED(status) ? WEXITSTATUS(status) : 125;
}
